import type { QueryFilter } from 'mongoose';
import { AddressModel, type Address } from '../../models/addressModel';
import { BillingModel, type Bill } from '../../models/billingModel';
import { OrderModel, type Order } from '../../models/orderModel';
import { ShippingRateModel, type ShippingRate } from '../../models/shippingRateModel';
import { UserModel, type User } from '../../models/userModel';
import { dateRange } from '../../utils/dates';
import { pageInfo, type Pagination } from '../../utils/pagination';
import { containsRegExp } from '../../utils/strings';
import type {
  BillAddress,
  BilledOrder,
  BillFilter,
  BillListItem,
  BillPage,
  BillParty,
} from './billing.types';
import { findSelectedRate, freightCharge } from './internal/billAmounts';

type Contact = Pick<User, '_id' | 'userName' | 'email' | 'phoneNumber'>;

const CONTACT_FIELDS = 'userName email phoneNumber';
const PRIMARY_PICKUP = { addressType: 'PICKUP', isPrimary: true, isDeleted: false } as const;

const toBillAddress = ({ serviceData }: Address): BillAddress => ({
  name: serviceData?.name,
  street1: serviceData?.street1,
  street2: serviceData?.street2,
  city: serviceData?.city,
  state: serviceData?.state,
  zip: serviceData?.zip,
  country: serviceData?.country,
});

const toParty = ({ _id, userName, email, phoneNumber }: Contact): BillParty => ({
  userId: _id,
  userName,
  email,
  phoneNumber,
});

interface BillOrders {
  orders: Map<string, Order>;
  quotes: Map<string, ShippingRate>;
  deliveryAddresses: Map<string | undefined, Address>;
}

const loadBillOrders = async (bills: Bill[]): Promise<BillOrders> => {
  const orderIds = bills.flatMap(({ orders }) => orders);
  const [orders, quotes] = await Promise.all([
    OrderModel.find({ _id: { $in: orderIds }, isDeleted: false }).lean(),
    ShippingRateModel.find({ orderId: { $in: orderIds }, selectedRate: { $exists: true } })
      .sort({ _id: -1 })
      .lean(),
  ]);
  const addresses = await AddressModel.find({
    serviceId: { $in: orders.map(({ toAddress }) => toAddress).filter((id) => id !== null) },
    addressType: 'DELIVERY',
    isDeleted: false,
  }).lean();
  return {
    orders: new Map(orders.map((order) => [order._id, order])),
    quotes: new Map(quotes.map((quote) => [quote.orderId, quote])),
    deliveryAddresses: new Map(addresses.map((address) => [address.serviceId, address])),
  };
};

const describeService = (order: Order, quote?: ShippingRate): Pick<BilledOrder, 'serviceName' | 'carrier'> => {
  const rate = findSelectedRate(quote);
  const imported = order.serviceName || '';
  return {
    serviceName: rate?.service || quote?.selectedRate?.service || imported,
    carrier: rate?.provider || imported,
  };
};

const toBilledOrder = (order: Order, quote?: ShippingRate, deliveryAddress?: Address): BilledOrder => {
  const { name, country } = deliveryAddress?.serviceData ?? {};
  return {
    orderId: order._id,
    orderDate: order.orderDate,
    trackingNumber: order.trackingNumber,
    discrepancyCharge: order.discrepancyCharge || 0,
    signatureCharge: order.signatureCharge || 0,
    category: order.shipments?.category,
    quantity: order.shipments?.quantity,
    billableWeight: order.billableWeight,
    ...describeService(order, quote),
    amount: order.price,
    totalFreightCharge: freightCharge(order),
    consignee: name || order.consignee || '',
    country: country || '',
  };
};

const toListItem = (
  bill: Bill,
  billedTo: BillListItem['billedTo'],
  billedFrom: BillListItem['billedFrom'],
  { orders, quotes, deliveryAddresses }: BillOrders,
): BillListItem => ({
  billingPeriod: bill.billingPeriod,
  billId: bill._id,
  billedTo,
  billedFrom,
  orders: bill.orders.flatMap((orderId) => {
    const order = orders.get(orderId);
    if (!order) return [];
    return [toBilledOrder(order, quotes.get(orderId), deliveryAddresses.get(order.toAddress ?? undefined))];
  }),
  billingDate: bill.billingDate,
  dueDate: bill.dueDate,
  services: (bill.services ?? []).map(({ serviceName, carrier, totalAmount, count }) => ({
    serviceName,
    carrier,
    totalAmount,
    count,
  })),
  totalAmount: bill.totalAmount,
  status: bill.status,
  amountReceived: bill.amountReceived,
  payableAmount: bill.payableAmount,
  totalFreightCharge: bill.totalFreightCharge,
  paidAmount: bill.paidAmount,
  pendingAmount: bill.pendingAmount,
});

/** The sender shown on bills: an administrator with their primary pickup address. */
const loadBilledFrom = async (admins: Contact[]): Promise<BillListItem['billedFrom']> => {
  const address = await AddressModel.findOne({ userId: { $in: admins.map(({ _id }) => _id) }, ...PRIMARY_PICKUP })
    .sort({ _id: 1 })
    .lean();
  const admin = admins.find(({ _id }) => address?.userId.equals(_id));
  return address && admin ? { ...toParty(admin), ...toBillAddress(address) } : null;
};

const selectBills = async (
  filter: QueryFilter<Bill>,
  { skip, limit }: Pagination,
): Promise<{ bills: Bill[]; total: number }> => {
  const [bills, total] = await Promise.all([
    BillingModel.find(filter).sort({ createdAt: -1, _id: 1 }).skip(skip).limit(limit).lean(),
    BillingModel.countDocuments(filter),
  ]);
  return { bills, total };
};

const loadBilledTo = async (bills: Bill[]): Promise<Map<string, BillListItem['billedTo']>> => {
  const userIds = bills.map(({ userId }) => userId);
  const [users, addresses] = await Promise.all([
    UserModel.find({ _id: { $in: userIds } }).select(CONTACT_FIELDS).lean(),
    AddressModel.find({ userId: { $in: userIds }, ...PRIMARY_PICKUP }).lean(),
  ]);
  const addressesByUser = new Map(addresses.map((address) => [address.userId.toString(), toBillAddress(address)]));
  return new Map(
    users.map((user) => {
      const userId = user._id.toString();
      return [userId, { ...toParty(user), address: addressesByUser.get(userId) ?? null }];
    }),
  );
};

const toPage = async (
  filter: QueryFilter<Bill>,
  pagination: Pagination,
  admins: Contact[],
  extras: (bill: Bill) => Partial<BillListItem>,
): Promise<BillPage> => {
  const { bills, total } = await selectBills(filter, pagination);
  const [billedTo, billedFrom, billOrders] = await Promise.all([
    loadBilledTo(bills),
    loadBilledFrom(admins),
    loadBillOrders(bills),
  ]);
  return {
    // Bills of accounts that no longer exist are left out.
    bills: bills.flatMap((bill) => {
      const recipient = billedTo.get(bill.userId.toString());
      return recipient ? [{ ...toListItem(bill, recipient, billedFrom, billOrders), ...extras(bill) }] : [];
    }),
    pageInfo: pageInfo(total, pagination),
  };
};

export const listCustomerBills = async (
  userId: string,
  pagination: Pagination,
  status?: string,
): Promise<BillPage> => {
  const admins = await UserModel.find({ role: 'ADMIN' }).select(CONTACT_FIELDS).lean();
  const filter = { userId, ...(status && { status: status.toUpperCase() }) } as QueryFilter<Bill>;
  return toPage(filter, pagination, admins, ({ updatedAt }) => ({ receiveDate: updatedAt }));
};

const searchBills = async (searchText: string): Promise<QueryFilter<Bill>[]> => {
  const pattern = containsRegExp(searchText);
  const [users, orders] = await Promise.all([
    UserModel.find({ $or: [{ userName: pattern }, { email: pattern }, { phoneNumber: pattern }] })
      .select('_id')
      .lean(),
    OrderModel.find({ $or: [{ _id: pattern }, { trackingNumber: pattern }] })
      .select('_id')
      .lean(),
  ]);
  return [
    { userId: { $in: users.map(({ _id }) => _id) } },
    { orders: { $in: orders.map(({ _id }) => _id) } },
    { _id: pattern },
  ];
};

/** Bills of all customers, sent from the administrator who asks for them. */
export const listAllBills = async (
  adminId: string,
  { status, userId, startDate, endDate, searchText }: BillFilter,
  pagination: Pagination,
): Promise<BillPage> => {
  const billingDate = dateRange(startDate, endDate);
  const filter = {
    ...(status && { status: status.toUpperCase() }),
    ...(userId && { userId }),
    ...(billingDate && { billingDate }),
    ...(searchText && { $or: await searchBills(searchText) }),
  } as QueryFilter<Bill>;
  const admins = await UserModel.find({ _id: adminId }).select(CONTACT_FIELDS).lean();
  return toPage(filter, pagination, admins, ({ paymentHistory }) => ({ paymentHistory: paymentHistory ?? [] }));
};
