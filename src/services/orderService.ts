import { AdminOrderModel } from '../models/adminOrderModel';
import { OrderModel } from '../models/orderModel';
import { ShippingRateModel } from '../models/shippingRateModel';
import type { AuthUser } from '../types/auth';
import { assertCanAccessOrder } from '../utils/access';
import { forbidden, notFound } from '../utils/appError';
import { renameId } from '../utils/documents';
import { runInTransaction } from '../utils/transaction';

const CANCELLED = { $set: { shipmentStatus: 'CANCELLED' } } as const;

const findOrder = async (orderId: string) => {
  const order = await OrderModel.findById(orderId).select('userId').lean();
  if (!order) throw notFound('Order not found');
  return order;
};

export const cancelOrder = async (requester: AuthUser, orderId: string): Promise<void> => {
  assertCanAccessOrder(requester, await findOrder(orderId), 'Not authorized to cancel this order');
  await OrderModel.updateOne({ _id: orderId }, CANCELLED);
};

/** Cancels an order that staff already started to fulfil, on both sides. */
export const cancelFulfilledOrder = async (orderId: string): Promise<void> => {
  await findOrder(orderId);
  await runInTransaction(async (session) => {
    const adminOrders = await AdminOrderModel.updateMany({ orderId }, CANCELLED, { session });
    if (adminOrders.matchedCount === 0) throw notFound('Admin order not found');
    await OrderModel.updateOne({ _id: orderId }, CANCELLED, { session });
  });
};

export const deleteOrder = async (requester: AuthUser, orderId: string): Promise<void> => {
  const order = await findOrder(orderId);
  if (!order.userId.equals(requester.userId)) throw forbidden('Not authorized to delete this order');
  await OrderModel.updateOne({ _id: orderId }, { $set: { isDeleted: true } });
};

export const listStoredRates = async (requester: AuthUser, orderId: string) => {
  assertCanAccessOrder(requester, await findOrder(orderId));
  const rates = await ShippingRateModel.find({ orderId }).lean();
  if (rates.length === 0) throw notFound('No rates found for this order');
  return rates.map(renameId);
};
