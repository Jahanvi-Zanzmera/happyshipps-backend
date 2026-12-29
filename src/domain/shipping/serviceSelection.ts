import { OrderModel } from '../../models/orderModel';
import { ShippingRateModel } from '../../models/shippingRateModel';
import { createOrderLabel } from '../../services/labelService';
import type { AuthUser } from '../../types/auth';
import { assertCanAccessOrder } from '../../utils/access';
import { notFound } from '../../utils/appError';
import { changedFields, renameId } from '../../utils/documents';
import { logger } from '../../utils/logger';
import { runInTransaction } from '../../utils/transaction';
import type { SelectedService, ServiceSelection } from './shipping.types';

/** Books a quoted service for an order and creates its shipment label. */
export const selectShippingService = async (
  orderId: string,
  requester: AuthUser,
  { rateId, service, isSignature }: ServiceSelection,
): Promise<SelectedService> => {
  const order = await OrderModel.findById(orderId);
  if (!order) throw notFound('Order not found');
  assertCanAccessOrder(requester, order);

  const quotes = await ShippingRateModel.find({ orderId });
  if (quotes.length === 0) throw notFound('Shipping rates not found');
  const quote = quotes.find(({ rates }) => rates.available?.some(({ id }) => id === rateId));
  const rate = quote?.rates.available.find(({ id }) => id === rateId);
  if (!quote || !rate) throw notFound('Shipping rate not found for the provided rateId');

  order.set({
    shipmentStatus: 'READY_TO_PICKUP',
    pickupStatus: 'PICKUP_SCHEDULE',
    serviceName: service.toUpperCase(),
    shipmentId: rate.shipmentId,
    price: Number(rate.rate),
    isSignature,
    signatureCharge: isSignature ? Number(rate.signatureRate ?? 0) : 0,
  });
  await runInTransaction(async (session) => {
    await ShippingRateModel.updateOne(
      { _id: quote._id },
      { $set: { selectedRate: { service: rate.service, rateId } } },
      { session },
    );
    await OrderModel.updateOne({ _id: orderId }, { $set: changedFields(order) }, { session });
    await ShippingRateModel.deleteMany({ orderId, 'selectedRate.rateId': { $exists: false } }, { session });
  });

  const selectedRate = { service: rate.service, rateId, details: rate };
  try {
    // The booking stands even when the label fails; it can be created again later.
    const labelUrl = await createOrderLabel(order.toObject());
    return { order: { ...renameId(order.toObject()), labelUrl }, selectedRate };
  } catch (error) {
    logger.error('Shipment label could not be created', { orderId, error });
    return { order: { ...renameId(order.toObject()), labelGenerationFailed: true }, selectedRate };
  }
};
