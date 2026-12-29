import type { ShipmentStatus } from '../../constants/statuses';
import { AdminOrderModel } from '../../models/adminOrderModel';
import { badRequest, notFound } from '../../utils/appError';
import { logger } from '../../utils/logger';
import type { EasyPostEvent, ShippoEvent } from './shipping.types';

const FALLBACK_STATUS: ShipmentStatus = 'PENDING';

/** `null` means the event is recorded but the order keeps its status: the parcel has not moved yet. */
const EASYPOST_STATUSES: Record<string, ShipmentStatus | null> = {
  pre_transit: null,
  in_transit: 'IN_TRANSIT',
  out_for_delivery: 'IN_TRANSIT',
  delivered: 'DELIVERED',
  return_to_sender: 'RETURNED',
  failure: 'NOT_DELIVERED',
  cancelled: 'NOT_DELIVERED',
};

const SHIPPO_STATUSES: Record<string, ShipmentStatus | null> = {
  pre_transit: null,
  transit: 'IN_TRANSIT',
  delivered: 'DELIVERED',
  returned: 'RETURNED',
  failure: 'NOT_DELIVERED',
};

const mapStatus = (statuses: Record<string, ShipmentStatus | null>, status?: string): ShipmentStatus | null => {
  const key = status?.toLowerCase() ?? '';
  return Object.hasOwn(statuses, key) ? statuses[key] : FALLBACK_STATUS;
};

const recordEvent = async (
  filter: Record<string, string>,
  status: ShipmentStatus | null,
  event: unknown,
): Promise<boolean> => {
  const result = await AdminOrderModel.updateOne(filter, {
    ...(status && { $set: { shipmentStatus: status } }),
    $push: { 'orderData.events': event },
  });
  return result.matchedCount > 0;
};

export const applyEasyPostEvent = async (event: EasyPostEvent): Promise<void> => {
  if (event.description !== 'tracker.created' && event.description !== 'tracker.updated') return;
  const shipmentId = event.result?.shipment_id;
  if (typeof shipmentId !== 'string') throw badRequest('Invalid tracking event');
  const status = mapStatus(EASYPOST_STATUSES, event.result?.status);
  const isKnown = await recordEvent({ 'orderData.shipments.shipmentId': shipmentId }, status, event);
  if (!isKnown) throw notFound('Order not found');
};

export const applyShippoEvent = async (event: ShippoEvent): Promise<void> => {
  if (event.event !== 'track_updated') return;
  const trackingNumber = event.data?.tracking_number;
  if (typeof trackingNumber !== 'string') throw badRequest('Invalid tracking event');
  const trackingStatus = event.data?.tracking_status;
  const status = mapStatus(
    SHIPPO_STATUSES,
    typeof trackingStatus === 'object' ? trackingStatus?.status : trackingStatus,
  );
  const isKnown = await recordEvent({ 'orderData.shipments.trackingCode': trackingNumber }, status, event);
  // Shippo also reports parcels that were not shipped through this system.
  if (!isKnown) logger.info('Ignored a Shippo event for an unknown parcel');
};
