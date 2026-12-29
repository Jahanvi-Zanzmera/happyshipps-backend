import { AddressModel, type Address } from '../../../models/addressModel';
import { AdminOrderModel, type AdminOrder } from '../../../models/adminOrderModel';
import type { Order } from '../../../models/orderModel';
import { RateModel } from '../../../models/rateModel';
import { ShippingRateModel, type QuotedRate, type ShippingRate } from '../../../models/shippingRateModel';
import { UserModel, type User } from '../../../models/userModel';
import { toAddressView } from '../../../utils/addressView';
import type { PersonView, SelectedRateView } from '../orders.types';

type Contact = Pick<User, '_id' | 'userName' | 'email' | 'phoneNumber'>;

const CONTACT_FIELDS = 'userName email phoneNumber';

/** Indexes items by key; the first item wins, as documents are listed oldest first. */
const indexBy = <T>(items: T[], key: (item: T) => string | undefined): Map<string, T> => {
  const index = new Map<string, T>();
  for (const item of items) {
    const value = key(item);
    if (value !== undefined && !index.has(value)) index.set(value, item);
  }
  return index;
};

export interface OrderRelations {
  sender: (order?: Order) => Contact | undefined;
  address: (serviceId?: string | null) => Address | undefined;
  quote: (orderId: string) => ShippingRate | undefined;
}

/** Loads everything a page of orders refers to with one query per collection. */
export const loadRelations = async (orders: Order[]): Promise<OrderRelations> => {
  const serviceIds = orders.flatMap(({ toAddress, fromAddress }) => [toAddress, fromAddress]).filter((id) => id !== null);
  const [users, addresses, quotes] = await Promise.all([
    UserModel.find({ _id: { $in: orders.map(({ userId }) => userId) } })
      .select(CONTACT_FIELDS)
      .lean(),
    AddressModel.find({ serviceId: { $in: serviceIds } }).sort({ _id: 1 }).lean(),
    ShippingRateModel.find({ orderId: { $in: orders.map(({ _id }) => _id) } })
      .sort({ _id: 1 })
      .lean(),
  ]);
  const usersById = indexBy<Contact>(users, ({ _id }) => _id.toString());
  const addressesById = indexBy<Address>(addresses, ({ serviceId }) => serviceId);
  const quotesByOrder = indexBy<ShippingRate>(quotes, ({ orderId }) => orderId);
  return {
    sender: (order) => (order ? usersById.get(order.userId.toString()) : undefined),
    address: (serviceId) => (serviceId ? addressesById.get(serviceId) : undefined),
    quote: (orderId) => quotesByOrder.get(orderId),
  };
};

export const loadAdminOrders = async (orderIds: string[]): Promise<Map<string, AdminOrder>> => {
  const adminOrders = await AdminOrderModel.find({ orderId: { $in: orderIds } }).sort({ _id: 1 }).lean();
  return indexBy<AdminOrder>(adminOrders, ({ orderId }) => orderId);
};

/** Delivery estimates from the rate catalogue, by service name. */
export const loadDeliveryEstimates = async (services: string[]): Promise<Map<string, string | undefined>> => {
  const rates = await RateModel.find({ service: { $in: services } }).sort({ _id: 1 }).lean();
  const byService = indexBy(rates, ({ service }) => service);
  return new Map([...byService].map(([service, rate]) => [service, rate.rateDetails[0]?.estimatedDays]));
};

/** The administrator orders are shipped from, with their primary pickup address. */
export const loadShipFrom = async (): Promise<PersonView> => {
  const admin = await UserModel.findOne({ role: 'ADMIN', isDeleted: false }).select(CONTACT_FIELDS).lean();
  if (!admin) return { address: null };
  const address = await AddressModel.findOne({
    userId: admin._id,
    addressType: 'PICKUP',
    isPrimary: true,
    isDeleted: false,
  }).lean();
  return { ...toContactView(admin), address: address ? toAddressView(address) : null };
};

const toContactView = (contact?: Contact): Omit<PersonView, 'address'> => ({
  id: contact?._id,
  userName: contact?.userName,
  email: contact?.email,
  phoneNumber: contact?.phoneNumber,
});

export const toPersonView = (contact?: Contact, address?: Address): PersonView => ({
  ...toContactView(contact),
  address: toAddressView(address),
});

/** The live carrier rate behind a selection. `null` when no carrier rates were ever fetched for the quote. */
const findCarrierRate = ({ rates, selectedRate }: ShippingRate): QuotedRate | null | undefined => {
  if (!rates.easypost || !rates.shippo) return null;
  return [...rates.easypost, ...rates.shippo].find(({ id }) => id === selectedRate?.rateId);
};

export const toSelectedRateView = (quote: ShippingRate): SelectedRateView => ({
  service: quote.selectedRate?.service,
  rateId: quote.selectedRate?.rateId,
  rate: findCarrierRate(quote),
});
