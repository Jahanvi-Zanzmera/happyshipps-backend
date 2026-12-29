import type { ClientSession } from 'mongoose';
import { AddressModel, type Address, type AddressDocument } from '../../models/addressModel';
import { AdminOrderModel } from '../../models/adminOrderModel';
import { OrderModel, type Order, type OrderDocument } from '../../models/orderModel';
import { createVerifiedAddress } from '../../services/addressService';
import type { PostalAddress } from '../../types/address';
import { notFound } from '../../utils/appError';
import { changedFields, renameId } from '../../utils/documents';
import { runInTransaction } from '../../utils/transaction';
import { removeFromBills } from '../billing/internal/billCorrections';
import type { OrderAdjustment, TrackingUpdate, WithId } from './orders.types';

const ADDRESS_FIELDS = [
  'name',
  'company',
  'street1',
  'street2',
  'city',
  'state',
  'zip',
  'country',
  'phone',
  'email',
] as const;

const CONTENT_FIELDS = ['items', 'category', 'quantity', 'price', 'SKU', 'HSNCode', 'weight'] as const;
const DIMENSION_FIELDS = ['length', 'width', 'height', 'weight'] as const;

const isChanged = (current: Address['serviceData'], next: PostalAddress): boolean =>
  ADDRESS_FIELDS.some((field) => (next[field] ?? '') !== (current?.[field] ?? ''));

const applyAdjustment = (
  order: OrderDocument,
  { price, packageDimension, shipments }: OrderAdjustment,
): void => {
  if (price !== undefined) order.price = price;
  for (const field of CONTENT_FIELDS) {
    if (shipments?.[field] !== undefined) order.set(`shipments.${field}`, shipments[field]);
  }
  for (const field of DIMENSION_FIELDS) {
    if (packageDimension?.[field] !== undefined) order.packageDimension[field] = packageDimension[field];
  }
  if (packageDimension?.weight !== undefined) order.billableWeight = packageDimension.weight;
};

/** Corrects an order. A new price or weight also takes it off its bill, so the next run bills it again. */
export const adjustOrder = (orderId: string, adjustment: OrderAdjustment): Promise<WithId<Order>> =>
  runInTransaction(async (session: ClientSession) => {
    const order = await OrderModel.findById(orderId).session(session);
    if (!order) throw notFound('Order not found');
    if (adjustment.price !== undefined || adjustment.packageDimension?.weight !== undefined) {
      await removeFromBills(order.toObject(), session);
      await AdminOrderModel.updateMany({ orderId }, { $set: { invoiced: false } }, { session });
      order.invoiced = false;
    }
    applyAdjustment(order, adjustment);
    await order.save({ session });
    return renameId(order.toObject());
  });

const findDeliveryAddress = async (order: Order): Promise<AddressDocument> => {
  const address = await AddressModel.findOne({ serviceId: order.toAddress ?? '', isDeleted: false });
  if (!address) throw notFound('Associated address not found');
  return address;
};

/** Sets the tracking number and, when the delivery address changed, has the new one verified. */
export const updateTracking = async (
  orderId: string,
  { trackingNumber, address }: TrackingUpdate,
): Promise<WithId<Order>> => {
  const order = await OrderModel.findOne({ _id: orderId, isDeleted: false });
  if (!order) throw notFound('Order not found');

  const hasAddress = address !== undefined && Object.keys(address).length > 0;
  const current = hasAddress ? await findDeliveryAddress(order.toObject()) : undefined;
  const replacement =
    address && current && isChanged(current.serviceData, address) ? await createVerifiedAddress(address) : undefined;

  if (trackingNumber !== undefined) order.trackingNumber = trackingNumber;
  if (replacement) order.toAddress = replacement.id;
  await runInTransaction(async (session) => {
    if (current && replacement) {
      await AddressModel.updateOne(
        { _id: current._id },
        { $set: { serviceData: replacement, serviceId: replacement.id } },
        { session },
      );
      await AdminOrderModel.updateMany({ orderId }, { $set: { toAddress: replacement.id } }, { session });
    }
    await OrderModel.updateOne({ _id: orderId }, { $set: changedFields(order) }, { session });
  });
  return renameId(order.toObject());
};
