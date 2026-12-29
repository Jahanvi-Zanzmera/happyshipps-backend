import { Types, type PipelineStage } from 'mongoose';
import { AddressModel } from '../../models/addressModel';
import { AdminOrderModel, type AdminOrder } from '../../models/adminOrderModel';
import { OrderModel, type Order } from '../../models/orderModel';
import { UserModel } from '../../models/userModel';
import type { PostalAddress } from '../../types/address';
import { toAddressView } from '../../utils/addressView';
import { endOfDay } from '../../utils/dates';
import { pageInfo, type Pagination } from '../../utils/pagination';
import { containsRegExp } from '../../utils/strings';
import {
  loadAdminOrders,
  loadDeliveryEstimates,
  loadRelations,
  loadShipFrom,
  toPersonView,
  toSelectedRateView,
  type OrderRelations,
} from './internal/orderRelations';
import { buildOrderMatch, selectAdminOrders, selectOrders } from './internal/orderSelection';
import type {
  AdminOrderFilter,
  AdminOrderListItem,
  EstimateListItem,
  Fulfilment,
  GeneratedOrdersOfUser,
  GeneratedOrdersPage,
  ListOptions,
  OrderFilter,
  OrderListItem,
  OrderPage,
  PickupFilter,
  PickupList,
} from './orders.types';

const sharedDetails = (order: Order) => ({
  orderId: order._id,
  serviceName: order.serviceName,
  orderDate: order.orderDate,
  price: order.price,
  shipmentStatus: order.shipmentStatus,
  pickupStatus: order.pickupStatus,
  trackingNumber: order.trackingNumber,
  shipments: order.shipments,
  packageDimension: order.packageDimension,
  discrepancyStatus: order.discrepancyStatus,
  discrepancyCharge: order.discrepancyCharge,
  billableWeight: order.billableWeight,
});

/** Orders of one customer, or of everyone when `userId` is left out. */
export const listOrders = async (
  filter: OrderFilter,
  { sort, pagination }: ListOptions,
  userId?: string,
): Promise<OrderPage<OrderListItem>> => {
  const match = { ...(await buildOrderMatch(filter)), ...(userId && { userId: new Types.ObjectId(userId) }) };
  const fulfilment = filter.orderType === 'ADMIN' ? 'missing' : 'any';
  const { items, total } = await selectOrders(match, fulfilment, sort, filter.orderId ? undefined : pagination);
  const info = filter.orderId ? undefined : pageInfo(total, pagination);
  if (items.length === 0) return { orders: [], pageInfo: info };

  const [relations, adminOrders, adminPickupAddress] = await Promise.all([
    loadRelations(items),
    loadAdminOrders(items.map(({ _id }) => _id)),
    loadShipFrom(),
  ]);
  const serviceOf = (order: Order) => relations.quote(order._id)?.selectedRate?.service ?? order.serviceName ?? '';
  const estimates = await loadDeliveryEstimates(items.map(serviceOf));

  const orders = items.map((order): OrderListItem => {
    const receiver = relations.address(order.toAddress);
    const quote = relations.quote(order._id);
    const estimatedDays = estimates.has(serviceOf(order)) ? estimates.get(serviceOf(order)) : null;
    return {
      id: order._id,
      receiverDetails: receiver ? toAddressView(receiver) : null,
      senderDetails: toPersonView(relations.sender(order), relations.address(order.fromAddress)),
      orderDetails: {
        ...sharedDetails(order),
        orderType: adminOrders.get(order._id)?.orderType ?? '',
        labelUrl: order.labelUrl,
        isSignature: order.isSignature,
        note: order.note,
        shippingRate: { selectedRate: { ...(quote && toSelectedRateView(quote)), estimatedDays } },
      },
      adminPickupAddress,
    };
  });
  return { orders, pageInfo: info };
};

/** A sum that stays `null` when one of its parts is unknown. */
const sumOrNull = (...amounts: (number | null | undefined)[]): number | null =>
  amounts.reduce<number | null>((sum, amount) => (sum === null || amount === null || amount === undefined ? null : sum + amount), 0);

/** Orders with their freight charge, split by whether staff have started fulfilling them. */
export const listEstimates = async (
  filter: OrderFilter,
  { sort, pagination }: ListOptions,
  fulfilment: Fulfilment,
  userId?: string,
): Promise<OrderPage<EstimateListItem>> => {
  // A lookup by id ignores the other filters, except the text search.
  const applied = filter.orderId ? { orderId: filter.orderId, searchText: filter.searchText } : filter;
  const match = { ...(await buildOrderMatch(applied)), ...(userId && { userId: new Types.ObjectId(userId) }) };
  const { items, total } = await selectOrders(match, fulfilment, sort, filter.orderId ? undefined : pagination);
  const relations = await loadRelations(items);

  const orders = items.map((order): EstimateListItem => {
    const quote = relations.quote(order._id);
    return {
      id: order._id,
      receiverDetails: toAddressView(relations.address(order.toAddress)),
      senderDetails: toPersonView(relations.sender(order), relations.address(order.fromAddress)),
      orderDetails: {
        ...sharedDetails(order),
        signatureCharge: order.signatureCharge,
        freightCharge: sumOrNull(order.price, order.discrepancyCharge, order.signatureCharge),
        shippingRate: quote ? { selectedRate: toSelectedRateView(quote) } : {},
      },
    };
  });
  return { orders, pageInfo: pageInfo(filter.orderId ? 1 : total, pagination) };
};

const toCustomerOrderFields = (order: Order) => ({
  userOrderPrice: order.price,
  pickupStatus: order.pickupStatus,
  shipments: order.shipments,
  trackingNumber: order.trackingNumber,
  labelUrl: order.labelUrl,
  packageDimension: order.packageDimension,
  discrepancyStatus: order.discrepancyStatus,
  discrepancyCharge: order.discrepancyCharge,
  isSignature: order.isSignature,
  note: order.note,
  consignee: order.consignee,
});

const toAdminOrderItem = (
  adminOrder: AdminOrder,
  order: Order | undefined,
  relations: OrderRelations,
): AdminOrderListItem => {
  const receiver = relations.address(order?.toAddress);
  const sender = relations.sender(order);
  const receiverView = toAddressView(receiver);
  return {
    orderId: adminOrder._id,
    receiverDetails: receiver
      ? { ...receiverView, name: receiverView.name || (order?.consignee ?? undefined) }
      : null,
    senderDetails: sender ? toPersonView(sender, relations.address(order?.fromAddress)) : null,
    orderDetails: {
      userOrderId: adminOrder.orderId,
      serviceName: adminOrder.serviceName,
      orderDate: adminOrder.orderDate,
      shippingDate: adminOrder.shippingDate,
      price: adminOrder.price,
      shipmentStatus: adminOrder.shipmentStatus,
      orderType: adminOrder.orderType,
      invoiced: adminOrder.invoiced,
      orderData: adminOrder.orderData,
      ...(order && toCustomerOrderFields(order)),
      selectedService: { service: relations.quote(adminOrder.orderId)?.selectedRate?.service, estimatedDays: null },
    },
  };
};

/** Fulfilment orders with the customer order behind each. */
export const listAdminOrders = async (
  filter: AdminOrderFilter,
  options: ListOptions,
): Promise<OrderPage<AdminOrderListItem>> => {
  const { items, total } = await selectAdminOrders(filter, options);
  const orders = await OrderModel.find({ _id: { $in: items.map(({ orderId }) => orderId) } }).lean();
  const ordersById = new Map(orders.map((order) => [order._id, order]));
  const relations = await loadRelations(orders);
  return {
    orders: items.map((adminOrder) => toAdminOrderItem(adminOrder, ordersById.get(adminOrder.orderId), relations)),
    pageInfo: pageInfo(total, options.pagination),
  };
};

const findUserIds = async (searchText?: string): Promise<Types.ObjectId[] | undefined> => {
  if (!searchText) return undefined;
  const users = await UserModel.find({ userName: containsRegExp(searchText) }).select('_id').lean();
  return users.map(({ _id }) => _id);
};

const toPickupAddress = (address: PostalAddress = {}): PickupList['orders'][number]['pickupAddress'] => {
  const text = (field: keyof PostalAddress): string => address[field] || '';
  return {
    name: text('name'),
    street1: text('street1'),
    street2: text('street2'),
    city: text('city'),
    state: text('state'),
    zip: text('zip'),
    country: text('country'),
    phone: text('phone'),
    email: address.email || null,
  };
};

/** Customers with parcels waiting to be collected, and where to collect them. */
export const listPickups = async ({ startDate, endDate, searchText }: PickupFilter): Promise<PickupList> => {
  const userIds = await findUserIds(searchText);
  if (userIds?.length === 0) return { orders: [], pageInfo: { total: 0 } };

  const counts = await OrderModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    {
      $match: {
        shipmentStatus: 'READY_TO_PICKUP',
        isDeleted: false,
        ...(startDate && {
          orderDate: { $gte: new Date(startDate), ...(endDate && { $lte: endOfDay(endDate) }) },
        }),
        ...(userIds && { userId: { $in: userIds } }),
      },
    },
    { $group: { _id: '$userId', count: { $sum: 1 }, first: { $min: '$createdAt' } } },
    { $sort: { first: 1 } },
  ]);
  const customerIds = counts.map(({ _id }) => _id);
  const [users, addresses] = await Promise.all([
    UserModel.find({ _id: { $in: customerIds } })
      .select('userName email phoneNumber')
      .lean(),
    AddressModel.find({
      userId: { $in: customerIds },
      addressType: 'PICKUP',
      isPrimary: true,
      isDeleted: false,
    }).lean(),
  ]);
  const usersById = new Map(users.map((user) => [user._id.toString(), user]));
  const addressesByUser = new Map(addresses.map(({ userId, serviceData }) => [userId.toString(), serviceData]));

  const orders = counts.flatMap(({ _id, count }) => {
    const userId = _id.toString();
    const user = usersById.get(userId);
    if (!user) return [];
    return [
      {
        userId,
        userName: user.userName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        orderCount: count,
        pickupAddress: toPickupAddress(addressesByUser.get(userId)),
      },
    ];
  });
  return { orders, pageInfo: { total: counts.reduce((sum, { count }) => sum + count, 0) } };
};

const generatedOrdersByUser = (searchText?: string): PipelineStage[] => [
  { $match: { shipmentStatus: 'ORDER_GENERATED', isDeleted: false, orderType: { $in: ['ADVANCED', 'SYSTEM'] } } },
  { $lookup: { from: OrderModel.collection.name, localField: 'orderId', foreignField: '_id', as: 'order' } },
  { $unwind: { path: '$order', preserveNullAndEmptyArrays: true } },
  { $lookup: { from: UserModel.collection.name, localField: 'order.userId', foreignField: '_id', as: 'sender' } },
  { $unwind: { path: '$sender', preserveNullAndEmptyArrays: true } },
  ...(searchText ? [{ $match: { 'sender.userName': containsRegExp(searchText) } }] : []),
  {
    $group: {
      _id: '$sender._id',
      userName: { $first: '$sender.userName' },
      email: { $first: '$sender.email' },
      phoneNumber: { $first: '$sender.phoneNumber' },
      orders: {
        $push: {
          orderId: '$_id',
          trackingNumber: '$order.trackingNumber',
          orderDate: '$orderDate',
          price: '$order.price',
          labelURL: { $ifNull: ['$orderData.shipments.postageLabel.labelUrl', ''] },
          serviceName: '$serviceName',
          consignee: '$order.consignee',
          packageDimension: '$order.packageDimension',
        },
      },
      orderCount: { $sum: 1 },
    },
  },
];

/** Generated orders that still have to be manifested, grouped by customer. */
export const listGeneratedOrdersByUser = async (
  pagination: Pagination,
  searchText?: string,
): Promise<GeneratedOrdersPage> => {
  const groups = generatedOrdersByUser(searchText);
  const [users, [totals]] = await Promise.all([
    AdminOrderModel.aggregate<GeneratedOrdersOfUser>([
      ...groups,
      { $sort: { userName: 1, _id: 1 } },
      { $skip: pagination.skip },
      { $limit: pagination.limit },
      { $project: { _id: 0, userId: '$_id', userName: 1, email: 1, phoneNumber: 1, orders: 1, orderCount: 1 } },
    ]).allowDiskUse(true),
    AdminOrderModel.aggregate<{ users: number; orders: number }>([
      ...groups,
      { $group: { _id: null, users: { $sum: 1 }, orders: { $sum: '$orderCount' } } },
    ]).allowDiskUse(true),
  ]);
  const total = totals?.users ?? 0;
  return {
    users,
    total,
    currentPage: pagination.page,
    size: pagination.limit,
    totalPages: Math.ceil(total / pagination.limit),
    totalOrders: totals?.orders ?? 0,
  };
};
