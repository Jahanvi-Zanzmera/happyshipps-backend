import { CARRIER_SERVICES } from '../constants/statuses';
import { uploadFile } from '../integrations/storage';
import { AddressModel } from '../models/addressModel';
import { AdminOrderModel } from '../models/adminOrderModel';
import { OrderModel, type Order } from '../models/orderModel';
import { UserModel } from '../models/userModel';
import { notFound } from '../utils/appError';
import { mapWithConcurrency } from '../utils/concurrency';
import { renderLabel, type LabelData } from './labelRenderer';

const CONCURRENT_LABELS = 5;

export interface OrderLabel {
  orderId: string;
  labelUrl: string;
}

export const uploadLabel = async (label: LabelData): Promise<string> =>
  uploadFile(await renderLabel(label), `shipment-labels/${Date.now()}-${label.orderId}.png`, 'image/png');

/** Labels show the carrier, not the service the shipment was booked through. */
const labelServiceName = (serviceName: string | null): string =>
  CARRIER_SERVICES.some((service) => service === serviceName?.toUpperCase()) ? 'USPS' : (serviceName ?? '');

/** Creates the parcel label of an order, stores it and returns its URL. */
export const createOrderLabel = async (order: Order): Promise<string> => {
  const [customer, address] = await Promise.all([
    UserModel.findById(order.userId).select('userName').lean(),
    AddressModel.findOne({ serviceId: order.toAddress ?? '' }).lean(),
  ]);
  if (!customer) throw notFound('User not found');
  if (!address?.serviceData) throw notFound('Delivery address not found');
  const labelUrl = await uploadLabel({
    orderId: order._id,
    senderName: customer.userName,
    serviceName: labelServiceName(order.serviceName),
    consignee: address.serviceData,
    trackingNumber: order.trackingNumber,
  });
  await OrderModel.updateOne({ _id: order._id }, { $set: { labelUrl } });
  return labelUrl;
};

/** Returns the labels of a user's own orders, creating those that are missing. */
export const getOrCreateLabels = async (orderIds: string[], userId: string): Promise<OrderLabel[]> => {
  const orders = await OrderModel.find({ _id: { $in: orderIds }, userId, isDeleted: false }).lean();
  const known = new Set(orders.map(({ _id }) => _id));
  const missing = orderIds.filter((id) => !known.has(id));
  if (missing.length > 0) throw notFound(`Orders not found: ${missing.join(', ')}`);
  return mapWithConcurrency(orders, CONCURRENT_LABELS, async (order) => ({
    orderId: order._id,
    labelUrl: order.labelUrl ?? (await createOrderLabel(order)),
  }));
};

/** Postage labels bought from the carrier. */
export const listCarrierLabels = async (orderIds: string[]) => {
  const orders = await AdminOrderModel.find({ orderId: { $in: orderIds } })
    .select('orderId orderData')
    .lean();
  if (orders.length === 0) throw notFound('No orders found');
  return orders.map(({ orderId, orderData }) => {
    const shipment = orderData?.shipments?.[0];
    return { orderId, labelUrl: shipment?.postageLabel?.labelUrl || null, trackingCode: shipment?.trackingCode || null };
  });
};
