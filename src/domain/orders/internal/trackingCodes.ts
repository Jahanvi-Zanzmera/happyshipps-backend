import { AdminOrderModel, type AdminOrder } from '../../../models/adminOrderModel';

/** Shorter codes would match unrelated scans. */
const MIN_CODE_LENGTH = 10;

const trackingCodes = (order: Pick<AdminOrder, 'orderData'>): string[] =>
  (order.orderData?.shipments ?? [])
    .map(({ trackingCode }) => String(trackingCode ?? '').trim())
    .filter((code) => code.length >= MIN_CODE_LENGTH);

export const hasTrackingCode = (order: Pick<AdminOrder, 'orderData'>): boolean => trackingCodes(order).length > 0;

/**
 * Finds the order a scanned barcode belongs to. Carrier barcodes often wrap the tracking code in
 * routing digits, so without an exact match the scan is searched for a known code.
 */
export const findOrderIdByScan = async (scan: string): Promise<string | undefined> => {
  const exact = await AdminOrderModel.findOne({ 'orderData.shipments.trackingCode': scan }).select('_id').lean();
  if (exact) return exact._id;

  const candidates = AdminOrderModel.find({ 'orderData.shipments.trackingCode': { $type: 'string' } })
    .select('orderData.shipments.trackingCode')
    .lean()
    .cursor();
  for await (const order of candidates) {
    if (trackingCodes(order).some((code) => scan.includes(code))) return order._id;
  }
  return undefined;
};
