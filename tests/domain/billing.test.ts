import { describe, expect, it } from 'vitest';
import { generateMonthlyBills, generatePendingBills } from '../../src/domain/billing/billGeneration';
import { recordPayment } from '../../src/domain/billing/payments';
import { adjustOrder } from '../../src/domain/orders/orderAdjustments';
import { AdminOrderModel } from '../../src/models/adminOrderModel';
import { BillingModel } from '../../src/models/billingModel';
import { OrderModel, type Order, type OrderDocument } from '../../src/models/orderModel';
import type { UserDocument } from '../../src/models/userModel';
import { useDatabase } from '../helpers/database';
import { createOrder, createUser } from '../helpers/fixtures';

const MARCH = new Date('2024-03-15T00:00:00Z');

const createFulfilledOrder = async (user: UserDocument, createdAt: string, fields: Partial<Order> = {}) => {
  const order = await createOrder(user, fields);
  await AdminOrderModel.create({
    _id: `HS_9${order._id.slice(3)}`,
    userId: user._id,
    orderId: order._id,
    price: order.price,
    createdAt: new Date(createdAt),
  });
  return order;
};

const addSecondLabel = (order: OrderDocument, createdAt: string) =>
  AdminOrderModel.create({
    _id: `HS_8${order._id.slice(3)}`,
    userId: order.userId,
    orderId: order._id,
    price: order.price,
    createdAt: new Date(createdAt),
  });

useDatabase();

describe('monthly bills', () => {
  it('contain every order of the month, including its last day, exactly once', async () => {
    const user = await createUser();
    const first = await createFulfilledOrder(user, '2024-03-01T00:00:00Z', { price: 100, discrepancyCharge: 5 });
    const last = await createFulfilledOrder(user, '2024-03-31T23:59:59Z', { price: 50, signatureCharge: 90 });
    const next = await createFulfilledOrder(user, '2024-04-01T00:00:00Z', { price: 1 });

    const run = await generateMonthlyBills({ date: MARCH, retries: 0 });
    expect(run.summary).toMatchObject({ successful: 1, failed: 0 });
    const again = await generateMonthlyBills({ date: MARCH, retries: 0 });
    expect(again.summary.successful).toBe(0);

    const bills = await BillingModel.find().lean();
    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({
      orders: [first._id, last._id],
      totalAmount: 150,
      totalFreightCharge: 95,
      payableAmount: 245,
      pendingAmount: 245,
      status: 'UNPAID',
    });
    expect((await OrderModel.findById(last._id).lean())?.invoiced).toBe(true);
    expect((await OrderModel.findById(next._id).lean())?.invoiced).toBe(false);
  });

  it('charge an order once when it has two labels in the same month', async () => {
    const user = await createUser();
    const order = await createFulfilledOrder(user, '2024-03-02', { price: 100, signatureCharge: 90 });
    await addSecondLabel(order, '2024-03-20');
    await generateMonthlyBills({ date: MARCH, retries: 0 });
    expect(await BillingModel.find().lean()).toMatchObject([
      { orders: [order._id], totalAmount: 100, payableAmount: 190, services: [{ count: 1, totalAmount: 100 }] },
    ]);
  });

  it.each([
    ['the same month', '2024-03-20'],
    ['a later month', '2024-04-10'],
  ])('do not charge again for a second label bought in %s after billing', async (_when, boughtAt) => {
    const user = await createUser();
    const order = await createFulfilledOrder(user, '2024-03-02', { price: 100 });
    await generateMonthlyBills({ date: MARCH, retries: 0 });
    await addSecondLabel(order, boughtAt);
    await generateMonthlyBills({ date: new Date(boughtAt), retries: 0 });
    await generatePendingBills();
    expect(await BillingModel.find().lean()).toMatchObject([{ orders: [order._id], payableAmount: 100 }]);
    expect(await AdminOrderModel.countDocuments({ invoiced: false })).toBe(0);
  });

  it('charge a corrected order with two labels once', async () => {
    const user = await createUser();
    const order = await createFulfilledOrder(user, '2024-03-02', { price: 100 });
    await addSecondLabel(order, '2024-04-10');
    await generatePendingBills();
    await adjustOrder(order._id, { price: 80 });
    await generatePendingBills();
    const bills = await BillingModel.find().lean();
    expect(bills.reduce((sum, { payableAmount }) => sum + payableAmount, 0)).toBe(80);
  });

  it('reopen when orders are added after payment', async () => {
    const user = await createUser();
    await createFulfilledOrder(user, '2024-03-02', { price: 100 });
    await generateMonthlyBills({ date: MARCH, retries: 0 });
    const billId = (await BillingModel.findOne().lean())?._id ?? '';
    await recordPayment({ userId: user._id.toString(), billId, amount: 100 });
    await createFulfilledOrder(user, '2024-03-20', { price: 40 });
    await generateMonthlyBills({ date: MARCH, retries: 0 });
    expect(await BillingModel.findById(billId).lean()).toMatchObject({
      status: 'PARTIAL_PAID',
      payableAmount: 140,
      paidAmount: 100,
      pendingAmount: 40,
    });
  });

  it('are created per month for everything still open', async () => {
    const user = await createUser();
    await createFulfilledOrder(user, '2024-01-10');
    await createFulfilledOrder(user, '2024-02-10');
    await generatePendingBills();
    const bills = await BillingModel.find().sort({ 'billingPeriod.from': 1 }).lean();
    expect(bills.map(({ billingPeriod }) => billingPeriod.from)).toEqual([new Date('2024-01-01'), new Date('2024-02-01')]);
  });

  it('skip customers who are not active', async () => {
    await createFulfilledOrder(await createUser({ isActive: false }), '2024-03-02');
    await generateMonthlyBills({ date: MARCH, retries: 0 });
    expect(await BillingModel.countDocuments()).toBe(0);
  });
});

describe('payments', () => {
  const createBill = async () => {
    const user = await createUser();
    const order = await createFulfilledOrder(user, '2024-03-02', { price: 100 });
    await generateMonthlyBills({ date: MARCH, retries: 0 });
    const billId = (await BillingModel.findOne().lean())?._id ?? '';
    return { order, billId, pay: (amount: number) => recordPayment({ userId: user._id.toString(), billId, amount }) };
  };

  it('move a bill from partly to fully paid and cannot exceed it', async () => {
    const { billId, pay } = await createBill();
    await pay(30);
    expect(await BillingModel.findById(billId).lean()).toMatchObject({ status: 'PARTIAL_PAID', pendingAmount: 70 });
    await expect(pay(71)).rejects.toMatchObject({ status: 400 });
    await pay(70);
    expect(await BillingModel.findById(billId).lean()).toMatchObject({ status: 'PAID', pendingAmount: 0 });
    await expect(pay(1)).rejects.toMatchObject({ status: 400 });
  });

  it('are not lost when two arrive at once', async () => {
    const { billId, pay } = await createBill();
    await Promise.all([pay(30), pay(40)]);
    const bill = await BillingModel.findById(billId).lean();
    expect(bill).toMatchObject({ paidAmount: 70, pendingAmount: 30 });
    expect(bill?.paymentHistory).toHaveLength(2);
  });

  it('take an order off its bill when its price changes', async () => {
    const { order, billId } = await createBill();
    await adjustOrder(order._id, { price: 80 });
    expect(await BillingModel.findById(billId).lean()).toMatchObject({ orders: [], services: [], payableAmount: 0 });
    expect(await OrderModel.findById(order._id).lean()).toMatchObject({ price: 80, invoiced: false });
  });
});
