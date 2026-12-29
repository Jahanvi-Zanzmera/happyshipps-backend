import type { ClientSession, Types } from 'mongoose';
import { AdminOrderModel } from '../../models/adminOrderModel';
import { BillingModel } from '../../models/billingModel';
import { OrderModel } from '../../models/orderModel';
import { ShippingRateModel } from '../../models/shippingRateModel';
import { UserModel } from '../../models/userModel';
import { formatDateOnly, startOfMonth } from '../../utils/dates';
import { generateBillId } from '../../utils/ids';
import { logger } from '../../utils/logger';
import { runInTransaction } from '../../utils/transaction';
import type { BillingDetail, BillingOutcome, BillingRun, BillingRunOptions } from './billing.types';
import {
  addUpCharges,
  billingPeriod,
  billStatus,
  dueDate,
  freightCharge,
  serviceOf,
  type BillTotals,
} from './internal/billAmounts';

const uninvoicedInMonth = (date: Date) => ({
  invoiced: false,
  createdAt: { $gte: startOfMonth(date), $lt: startOfMonth(date, 1) },
});

const collectCharges = async (
  userId: Types.ObjectId | string,
  date: Date,
  session: ClientSession,
): Promise<{ orderIds: string[]; alreadyBilled: string[]; totals: BillTotals }> => {
  const adminOrders = await AdminOrderModel.find({ userId, ...uninvoicedInMonth(date) })
    .select('orderId')
    .session(session)
    .lean();
  // An order has one fulfilment order per label, but its customer pays for it once.
  const ids = [...new Set(adminOrders.map(({ orderId }) => orderId))];
  const orders = await OrderModel.find({ _id: { $in: ids } }).session(session).lean();
  const quotes = await ShippingRateModel.find({ orderId: { $in: ids } }).sort({ _id: -1 }).session(session).lean();
  const ordersById = new Map(orders.map((order) => [order._id, order]));
  // Newest first, so the oldest quote of an order is the one that stays in the map.
  const quotesByOrder = new Map(quotes.map((quote) => [quote.orderId, quote]));

  // Fulfilment orders whose customer order is gone cannot be priced and stay uninvoiced.
  const alreadyBilled = ids.filter((id) => ordersById.get(id)?.invoiced);
  const orderIds = ids.filter((id) => ordersById.has(id) && !ordersById.get(id)?.invoiced);
  const charges = orderIds.map((id) => {
    const order = ordersById.get(id);
    return {
      service: serviceOf(quotesByOrder.get(id)),
      price: order?.price ?? 0,
      freight: freightCharge(order ?? {}),
    };
  });
  return { orderIds, alreadyBilled, totals: addUpCharges(charges) };
};

const saveBill = async (
  userId: Types.ObjectId | string,
  date: Date,
  orderIds: string[],
  totals: BillTotals,
  session: ClientSession,
): Promise<string> => {
  const period = billingPeriod(date);
  const existing = await BillingModel.findOne({
    userId,
    'billingPeriod.from': period.from,
    'billingPeriod.to': period.to,
  }).session(session);

  if (existing) {
    const payableAmount = existing.payableAmount + totals.payableAmount;
    existing.set({
      services: [...existing.services, ...totals.services],
      orders: [...existing.orders, ...orderIds],
      totalAmount: existing.totalAmount + totals.totalAmount,
      totalFreightCharge: existing.totalFreightCharge + totals.totalFreightCharge,
      payableAmount,
      pendingAmount: Math.max(0, payableAmount - existing.paidAmount),
      // New orders reopen a bill that was already paid.
      status: billStatus(existing.paidAmount, payableAmount),
    });
    await existing.save({ session });
    return existing._id;
  }

  const billId = await generateBillId(BillingModel, session);
  await BillingModel.create(
    [
      {
        _id: billId,
        userId,
        billingPeriod: period,
        billingDate: date,
        dueDate: dueDate(date),
        orders: orderIds,
        ...totals,
        pendingAmount: totals.payableAmount,
      },
    ],
    { session },
  );
  return billId;
};

/** Bills a customer's uninvoiced orders of one month. Returns the bill's id, or null if there was nothing to bill. */
const billCustomer = (userId: Types.ObjectId | string, date: Date): Promise<string | null> =>
  runInTransaction(async (session) => {
    const { orderIds, alreadyBilled, totals } = await collectCharges(userId, date, session);
    const invoiced = { $set: { invoiced: true } };
    await AdminOrderModel.updateMany({ orderId: { $in: [...orderIds, ...alreadyBilled] } }, invoiced, { session });
    if (orderIds.length === 0) return null;
    const billId = await saveBill(userId, date, orderIds, totals, session);
    await OrderModel.updateMany({ _id: { $in: orderIds } }, invoiced, { session });
    return billId;
  });

const tryToBill = async (userId: string, date: Date, retry = 0): Promise<BillingDetail> => {
  try {
    const billId = await billCustomer(userId, date);
    if (!billId) {
      return { userId, status: 'SKIPPED', message: 'No billable orders found or bill already exists' };
    }
    return { userId, status: 'SUCCESS', message: `Bill generated${retry ? ` on retry #${retry}` : ''}: ${billId}` };
  } catch (error) {
    logger.error('Bill generation failed', { userId, retry, error });
    return { userId, status: 'FAILED', message: `${retry ? `Retry #${retry}: ` : ''}Bill could not be generated` };
  }
};

const billEligibleCustomers = async (date: Date): Promise<BillingDetail[]> => {
  const userIds = await AdminOrderModel.distinct('userId', uninvoicedInMonth(date));
  if (userIds.length === 0) return [];
  const withOrders = new Set(userIds.map(String));
  const customers = await UserModel.find({
    role: 'CUSTOMER',
    isActive: true,
    isVerified: true,
    isAdminApproved: true,
    isDeleted: false,
  })
    .select('_id')
    .lean();

  const details: BillingDetail[] = [];
  for (const { _id } of customers) {
    const userId = _id.toString();
    details.push(
      withOrders.has(userId)
        ? await tryToBill(userId, date)
        : { userId, status: 'SKIPPED', message: 'No uninvoiced orders found for this billing period' },
    );
  }
  return details;
};

/** Bills every eligible customer for one month. */
export const generateMonthlyBills = async ({ date, retries }: BillingRunOptions): Promise<BillingRun> => {
  const billingDate = date ?? new Date();
  const details = await billEligibleCustomers(billingDate);
  const failures = details.filter(({ status }) => status === 'FAILED');

  for (let retry = 1; retry <= retries; retry += 1) {
    for (const [index, detail] of details.entries()) {
      if (detail.status !== 'FAILED') continue;
      details[index] = await tryToBill(detail.userId, billingDate, retry);
      if (details[index].status === 'FAILED') failures.push(details[index]);
    }
  }

  const count = (outcome: BillingOutcome) => details.filter(({ status }) => status === outcome).length;
  return {
    generationDate: formatDateOnly(billingDate),
    usedDate: date ? formatDateOnly(date) : 'current date',
    summary: {
      totalProcessed: details.length,
      successful: count('SUCCESS'),
      failed: count('FAILED'),
      skipped: count('SKIPPED'),
      retryAttempts: retries,
    },
    details,
    ...(failures.length > 0 && { failures }),
  };
};

/** Bills every uninvoiced order, whatever its month. Run by the monthly job. */
export const generatePendingBills = async (): Promise<BillingDetail[]> => {
  const months = await AdminOrderModel.aggregate<{ userId: Types.ObjectId; createdAt: Date }>([
    { $match: { invoiced: false } },
    {
      $group: {
        _id: { userId: '$userId', month: { $dateToString: { date: '$createdAt', format: '%Y-%m' } } },
        createdAt: { $min: '$createdAt' },
      },
    },
    { $sort: { createdAt: 1 } },
    { $project: { _id: 0, userId: '$_id.userId', createdAt: 1 } },
  ]);
  const details: BillingDetail[] = [];
  for (const { userId, createdAt } of months) details.push(await tryToBill(userId.toString(), createdAt));
  return details;
};
