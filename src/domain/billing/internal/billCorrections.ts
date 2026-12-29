import type { ClientSession } from 'mongoose';
import { BillingModel, type BillDocument } from '../../../models/billingModel';
import type { Order } from '../../../models/orderModel';
import { ShippingRateModel } from '../../../models/shippingRateModel';
import { billStatus, freightCharge, serviceOf } from './billAmounts';

const removeServiceLine = async (bill: BillDocument, order: Order, session: ClientSession): Promise<void> => {
  const quote = await ShippingRateModel.findOne({ orderId: order._id }).sort({ _id: 1 }).session(session).lean();
  const service = serviceOf(quote ?? undefined);
  const line =
    bill.services.find((item) => item.serviceName === service.serviceName && item.carrier === service.carrier) ??
    // Bills of imported orders are grouped by carrier only.
    bill.services.find((item) => item.serviceName === order.serviceName);
  if (!line) return;
  line.count -= 1;
  line.totalAmount = Math.max(0, line.totalAmount - (order.price ?? 0));
  bill.set('services', bill.services.filter(({ count }) => count > 0));
};

/** Takes an order off the bills it is on, with everything it added to them. */
export const removeFromBills = async (order: Order, session: ClientSession): Promise<void> => {
  const bills = await BillingModel.find({ orders: order._id }).session(session);
  const price = order.price ?? 0;
  const freight = freightCharge(order);
  for (const bill of bills) {
    await removeServiceLine(bill, order, session);
    const payableAmount = Math.max(0, bill.payableAmount - price - freight);
    bill.set({
      orders: bill.orders.filter((id) => id !== order._id),
      totalAmount: Math.max(0, bill.totalAmount - price),
      totalFreightCharge: Math.max(0, bill.totalFreightCharge - freight),
      payableAmount,
      pendingAmount: Math.max(0, payableAmount - bill.paidAmount),
      status: billStatus(bill.paidAmount, payableAmount),
    });
    await bill.save({ session });
  }
};
