import type { ClientSession, Types } from 'mongoose';
import { storeAddress } from '../../integrations/easypost';
import { AddressModel } from '../../models/addressModel';
import { OrderModel, type Order } from '../../models/orderModel';
import { toPostalAddress } from '../../services/addressService';
import type { AuthUser } from '../../types/auth';
import type { ProviderAddress } from '../../types/address';
import { assertCanAccessOrder, resolveUserId } from '../../utils/access';
import { badRequest, notFound } from '../../utils/appError';
import { changedFields } from '../../utils/documents';
import { generateOrderId } from '../../utils/ids';
import { runInTransaction } from '../../utils/transaction';
import { billableWeightGrams } from '../shipping/internal/weight';
import type { NewOrder, OrderChanges, OrderResponse } from './orders.types';

const toResponse = ({ _id, ...order }: Order): OrderResponse => ({ ...order, orderId: _id });

const saveDeliveryAddress = async (
  userId: Types.ObjectId | string,
  address: ProviderAddress,
  session: ClientSession,
): Promise<void> => {
  await AddressModel.create(
    [{ userId, addressType: 'DELIVERY', serviceName: 'EASYPOST', serviceId: address.id, serviceData: address }],
    { session },
  );
};

/** Places an order for the requester, or for `requestedUserId` when staff place it. */
export const placeOrder = async (
  requester: AuthUser,
  input: NewOrder,
  requestedUserId?: string,
): Promise<OrderResponse> => {
  const userId = resolveUserId(requester, requestedUserId);
  const toAddress = await storeAddress(toPostalAddress(input.toAddress));
  const orderId = await generateOrderId(OrderModel);
  const order = await runInTransaction(async (session) => {
    await saveDeliveryAddress(userId, toAddress, session);
    const [created] = await OrderModel.create(
      [
        {
          _id: orderId,
          userId,
          toAddress: toAddress.id,
          fromAddress: input.fromAddressId,
          shipments: input.shipments,
          packageDimension: input.packageDimension,
          shipmentStatus: 'PENDING',
          pickupStatus: 'PENDING',
          note: input.note,
          billableWeight: billableWeightGrams(input.packageDimension),
        },
      ],
      { session },
    );
    return created.toObject();
  });
  return toResponse(order);
};

/** Changes an order that has not entered fulfilment yet. */
export const updateOrder = async (
  requester: AuthUser,
  orderId: string,
  { toAddress, fromAddress, shipments, packageDimension, note }: OrderChanges,
): Promise<OrderResponse> => {
  const order = await OrderModel.findById(orderId);
  if (!order) throw notFound('Order not found');
  assertCanAccessOrder(requester, order, 'Not authorized to update this order');
  if (order.shipmentStatus !== 'PENDING') throw badRequest('Order can only be updated when status is PENDING');

  const newAddress = toAddress && (await storeAddress(toPostalAddress(toAddress)));
  if (newAddress) order.toAddress = newAddress.id;
  if (fromAddress) order.fromAddress = fromAddress;
  if (shipments) order.set('shipments', shipments);
  if (note) order.note = note;
  if (packageDimension) {
    const { length, width, height, weight } = order.packageDimension;
    const parcel = {
      length: packageDimension.length || length,
      width: packageDimension.width || width,
      height: packageDimension.height || height,
      weight: packageDimension.weight || weight,
    };
    order.set({ packageDimension: parcel, billableWeight: billableWeightGrams(parcel) });
  }

  const updated = await runInTransaction(async (session) => {
    if (newAddress) await saveDeliveryAddress(order.userId, newAddress, session);
    // The status is checked again, so an order that was booked meanwhile is not changed.
    return OrderModel.findOneAndUpdate(
      { _id: orderId, shipmentStatus: 'PENDING' },
      { $set: changedFields(order) },
      { session, returnDocument: 'after', runValidators: true },
    ).lean();
  });
  if (!updated) throw badRequest('Order can only be updated when status is PENDING');
  return toResponse(updated);
};
