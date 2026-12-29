import type { PipelineStage, QueryFilter, SortOrder } from 'mongoose';
import { AdminOrderModel, type AdminOrder } from '../../../models/adminOrderModel';
import { OrderModel, type Order } from '../../../models/orderModel';
import { UserModel } from '../../../models/userModel';
import { dateRange } from '../../../utils/dates';
import type { Pagination } from '../../../utils/pagination';
import { containsRegExp } from '../../../utils/strings';
import type { AdminOrderFilter, Fulfilment, ListOptions, OrderFilter } from '../orders.types';

export interface Selection<T> {
  items: T[];
  total: number;
}

const AWAITING_FULFILMENT = ['READY_TO_PICKUP', 'MANIFEST'];

const findUserIdsByName = async (searchText: string) => {
  const users = await UserModel.find({ userName: containsRegExp(searchText) }).select('_id').lean();
  return users.map(({ _id }) => _id);
};

const searchOrders = async (searchText: string) => {
  const pattern = containsRegExp(searchText);
  return [
    { _id: pattern },
    { trackingNumber: pattern },
    { consignee: pattern },
    { userId: { $in: await findUserIdsByName(searchText) } },
  ];
};

const shipmentStatusCondition = ({ orderType, status }: OrderFilter): unknown => {
  if (status && status !== 'all') return status;
  return orderType === 'ADMIN' ? { $in: AWAITING_FULFILMENT } : orderType;
};

export const buildOrderMatch = async (filter: OrderFilter): Promise<Record<string, unknown>> => {
  const { orderId, pickupType, service, startDate, endDate, searchText } = filter;
  const shipmentStatus = shipmentStatusCondition(filter);
  const orderDate = dateRange(startDate, endDate);
  return {
    isDeleted: false,
    ...(shipmentStatus ? { shipmentStatus } : {}),
    ...(pickupType && { pickupStatus: pickupType }),
    ...(service && { serviceName: service }),
    ...(orderDate && { orderDate }),
    ...(orderId && { _id: orderId }),
    ...(searchText && { $or: await searchOrders(searchText) }),
  };
};

const withFulfilment = (match: Record<string, unknown>, fulfilment: Fulfilment): PipelineStage[] => {
  if (fulfilment === 'any') return [{ $match: match }];
  return [
    { $match: match },
    { $lookup: { from: AdminOrderModel.collection.name, localField: '_id', foreignField: 'orderId', as: 'adminOrders' } },
    { $match: { adminOrders: fulfilment === 'missing' ? { $size: 0 } : { $ne: [] } } },
    { $project: { adminOrders: 0 } },
  ];
};

export const countOrders = async (match: Record<string, unknown>, fulfilment: Fulfilment): Promise<number> => {
  const [result] = await OrderModel.aggregate<{ total: number }>([
    ...withFulfilment(match, fulfilment),
    { $count: 'total' },
  ]);
  return result?.total ?? 0;
};

/** Without `pagination`, every match is returned; use that only for lookups by id. */
export const selectOrders = async (
  match: Record<string, unknown>,
  fulfilment: Fulfilment,
  sort: ListOptions['sort'],
  pagination?: Pagination,
): Promise<Selection<Order>> => {
  const [items, total] = await Promise.all([
    OrderModel.aggregate<Order>([
      ...withFulfilment(match, fulfilment),
      { $sort: { createdAt: sort === 'asc' ? 1 : -1, _id: 1 } },
      ...(pagination ? [{ $skip: pagination.skip }, { $limit: pagination.limit }] : []),
    ]).allowDiskUse(true),
    countOrders(match, fulfilment),
  ]);
  return { items, total };
};

const searchAdminOrders = async (searchText: string): Promise<QueryFilter<AdminOrder>[]> => {
  const pattern = containsRegExp(searchText);
  const orders = await OrderModel.find({
    $or: [
      { trackingNumber: pattern },
      { consignee: pattern },
      { userId: { $in: await findUserIdsByName(searchText) } },
    ],
  })
    .select('_id')
    .lean();
  return [{ orderId: pattern }, { orderId: { $in: orders.map(({ _id }) => _id) } }];
};

export const selectAdminOrders = async (
  { shipmentStatus, orderType, service, startDate, endDate, searchText }: AdminOrderFilter,
  { sort, pagination }: ListOptions,
): Promise<Selection<AdminOrder>> => {
  const orderDate = dateRange(startDate, endDate);
  const filter = {
    isDeleted: false,
    ...(shipmentStatus && { shipmentStatus }),
    ...(orderType && { orderType }),
    ...(service && { serviceName: service }),
    ...(orderDate && { orderDate }),
    ...(searchText && { $or: await searchAdminOrders(searchText) }),
  } as QueryFilter<AdminOrder>;
  const order: Record<string, SortOrder> = { orderDate: sort === 'asc' ? 1 : -1, _id: 1 };
  const [items, total] = await Promise.all([
    AdminOrderModel.find(filter).sort(order).skip(pagination.skip).limit(pagination.limit).lean(),
    AdminOrderModel.countDocuments(filter),
  ]);
  return { items, total };
};
