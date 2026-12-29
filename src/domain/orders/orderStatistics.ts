import { Types } from 'mongoose';
import { AdminOrderModel } from '../../models/adminOrderModel';
import { OrderModel } from '../../models/orderModel';
import { countOrders } from './internal/orderSelection';
import type { FreightStatistics, OrderStatistics } from './orders.types';

export const getCustomerStatistics = async (userId: string): Promise<OrderStatistics> => {
  const [totalOrders, pendingOrders, approvedOrders] = await Promise.all([
    OrderModel.countDocuments({ userId }),
    OrderModel.countDocuments({ userId, shipmentStatus: 'PENDING' }),
    AdminOrderModel.countDocuments({ userId, shipmentStatus: { $ne: 'PENDING' } }),
  ]);
  return { totalOrders, pendingOrders, approvedOrders };
};

/** Pending orders are ready to ship but have no fulfilment order yet. */
export const getOverallStatistics = async (): Promise<OrderStatistics> => {
  const [approvedOrders, pendingOrders] = await Promise.all([
    AdminOrderModel.countDocuments({ shipmentStatus: { $ne: 'PENDING' } }),
    countOrders({ shipmentStatus: { $in: ['READY_TO_PICKUP', 'MANIFEST'] } }, 'missing'),
  ]);
  return { totalOrders: pendingOrders + approvedOrders, pendingOrders, approvedOrders };
};

/** Freight total of a customer's orders. Orders count as estimated once staff have started fulfilling them. */
export const getFreightStatistics = async (
  userId: string,
  status: 'estimated' | 'unestimated',
): Promise<FreightStatistics> => {
  const orders = await OrderModel.find({ userId: new Types.ObjectId(userId), isDeleted: false })
    .select('price discrepancyCharge signatureCharge')
    .lean();
  const fulfilled = await AdminOrderModel.distinct('orderId', { orderId: { $in: orders.map(({ _id }) => _id) } });
  const fulfilledIds = new Set(fulfilled);
  const selected = orders.filter(({ _id }) => fulfilledIds.has(_id) === (status === 'estimated'));
  return {
    totalFreightCharge: selected.reduce(
      (sum, { price, discrepancyCharge, signatureCharge }) =>
        sum + (price ?? 0) + (discrepancyCharge ?? 0) + (signatureCharge ?? 0),
      0,
    ),
    totalOrders: selected.length,
  };
};
