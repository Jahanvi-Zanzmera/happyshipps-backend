export const SHIPMENT_STATUSES = [
  'PENDING',
  'READY_TO_PICKUP',
  'MANIFEST',
  'ORDER_IN_BOUND',
  'ORDER_GENERATED',
  'ORDER_OUT_BOUND',
  'IN_TRANSIT',
  'DELIVERED',
  'NOT_DELIVERED',
  'RETURNED',
  'CANCELLED',
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const PICKUP_STATUSES = [
  'PENDING',
  'OUT_OF_PICKUP',
  'PICKUP_RESHEDULED',
  'PICKUP_SCHEDULE',
  'PICKUP',
  'PICKUP_ERROR',
  'PICKUP_CANCEL',
  'PICKUP_FAIL',
  'PICKUP_DONE',
] as const;
export type PickupStatus = (typeof PICKUP_STATUSES)[number];

export const ADMIN_ORDER_TYPES = ['ADVANCED', 'SYSTEM', 'MANUAL'] as const;
export type AdminOrderType = (typeof ADMIN_ORDER_TYPES)[number];

export const DISCREPANCY_STATUSES = ['NO_DISCREPANCY', 'PENDING', 'RESOLVED'] as const;
export type DiscrepancyStatus = (typeof DISCREPANCY_STATUSES)[number];

export const BILL_STATUSES = ['UNPAID', 'PAID', 'PARTIAL_PAID'] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

export const INVOICE_STATUSES = ['ISSUED', 'PAID', 'UNPAID'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const ADDRESS_TYPES = ['DELIVERY', 'PICKUP'] as const;
export type AddressType = (typeof ADDRESS_TYPES)[number];

export const CARRIER_SERVICES = ['EASYPOST', 'SHIPPO'] as const;
export type CarrierService = (typeof CARRIER_SERVICES)[number];
