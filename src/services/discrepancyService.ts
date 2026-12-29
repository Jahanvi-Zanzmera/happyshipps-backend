import type { PipelineStage } from 'mongoose';
import { AddressModel, type Address } from '../models/addressModel';
import { OrderModel, type Order } from '../models/orderModel';
import { UserModel, type User } from '../models/userModel';
import { WeightDiscrepancyModel, type WeightDiscrepancy } from '../models/weightDiscrepancyModel';
import { toAddressView } from '../utils/addressView';
import { dateRange } from '../utils/dates';
import { renameId } from '../utils/documents';
import { pageInfo, type Pagination } from '../utils/pagination';
import { containsRegExp } from '../utils/strings';

export interface DiscrepancyFilter {
  orderId?: string;
  status?: string;
  orderType?: string;
  pickupType?: string;
  service?: string;
  startDate?: string;
  endDate?: string;
  searchText?: string;
}

type DiscrepancyRow = WeightDiscrepancy & { order: Order; sender: User; receivers: Address[] };

export const getDiscrepancyStatistics = async () => {
  const [totalDiscrepancy, pendingDiscrepancy, resolvedDiscrepancy] = await Promise.all([
    WeightDiscrepancyModel.countDocuments(),
    WeightDiscrepancyModel.countDocuments({ status: 'PENDING' }),
    WeightDiscrepancyModel.countDocuments({ status: 'RESOLVED' }),
  ]);
  return { totalDiscrepancy, pendingDiscrepancy, resolvedDiscrepancy };
};

/** Discrepancies joined with their order, customer and delivery address. */
const joinedDiscrepancies = (filter: DiscrepancyFilter): PipelineStage[] => {
  const { orderId, status, orderType, pickupType, service, startDate, endDate, searchText } = filter;
  const orderDate = dateRange(startDate, endDate);
  const pattern = searchText && containsRegExp(searchText);
  return [
    { $match: { ...(orderId && { orderId }), ...(status && status !== 'all' && { status }) } },
    { $lookup: { from: OrderModel.collection.name, localField: 'orderId', foreignField: '_id', as: 'order' } },
    { $unwind: '$order' },
    {
      $match: {
        ...(orderType && { 'order.shipmentStatus': orderType }),
        ...(pickupType && { 'order.pickupStatus': pickupType }),
        ...(service && { 'order.serviceName': service }),
        ...(orderDate && { 'order.orderDate': orderDate }),
      },
    },
    { $lookup: { from: UserModel.collection.name, localField: 'order.userId', foreignField: '_id', as: 'sender' } },
    { $unwind: '$sender' },
    {
      $lookup: {
        from: AddressModel.collection.name,
        localField: 'order.toAddress',
        foreignField: 'serviceId',
        as: 'receivers',
      },
    },
    ...(pattern
      ? [
          {
            $match: {
              $or: [
                { orderId: pattern },
                { 'sender.userName': pattern },
                { 'order.trackingNumber': pattern },
                { 'receivers.serviceData.name': pattern },
              ],
            },
          },
        ]
      : []),
  ];
};

const toListItem = ({ order, sender, receivers, ...row }: DiscrepancyRow) => ({
  ...renameId(row),
  orderDetails: {
    serviceName: order.serviceName,
    orderDate: order.orderDate,
    shipmentStatus: order.shipmentStatus,
    pickupStatus: order.pickupStatus,
    trackingNumber: order.trackingNumber,
    shipments: order.shipments,
    packageDimension: order.packageDimension,
    discrepancyStatus: order.discrepancyStatus,
    discrepancyCharge: order.discrepancyCharge,
    billableWeight: order.billableWeight,
  },
  senderDetails: {
    id: sender._id,
    userName: sender.userName,
    email: sender.email,
    phoneNumber: sender.phoneNumber,
  },
  receiverDetails: receivers[0] ? toAddressView(receivers[0]) : null,
});

export const listDiscrepancies = async (
  filter: DiscrepancyFilter,
  sort: 'asc' | 'desc',
  pagination: Pagination,
) => {
  const joined = joinedDiscrepancies(filter);
  const [rows, [count]] = await Promise.all([
    WeightDiscrepancyModel.aggregate<DiscrepancyRow>([
      ...joined,
      { $sort: { createdAt: sort === 'asc' ? 1 : -1, _id: 1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $project: { __v: 0 } },
    ]),
    WeightDiscrepancyModel.aggregate<{ total: number }>([...joined, { $count: 'total' }]),
  ]);
  return { discrepancies: rows.map(toListItem), pageInfo: pageInfo(count?.total ?? 0, pagination) };
};
