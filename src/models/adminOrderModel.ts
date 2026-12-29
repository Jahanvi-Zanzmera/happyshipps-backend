import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import {
  ADMIN_ORDER_TYPES,
  SHIPMENT_STATUSES,
  type AdminOrderType,
  type ShipmentStatus,
} from '../constants/statuses';

/** One parcel of a carrier shipment. Carrier-specific fields are kept as received. */
export interface CarrierShipment {
  shipmentId?: string;
  trackingCode?: string;
  status?: string;
  parcel?: Record<string, unknown>;
  postageLabel?: { id?: string; labelUrl?: string };
  selectedRate?: Record<string, unknown>;
  tracker?: Record<string, unknown>;
}

export interface CarrierOrderData {
  orderId?: string;
  status?: string;
  createdAt?: string;
  updatedAt?: string;
  shipments: CarrierShipment[];
  events?: unknown[];
  rates?: unknown[];
}

/** The fulfilment side of a customer order, handled by staff. */
export interface AdminOrder {
  _id: string;
  userId: Types.ObjectId;
  orderCreatorId?: Types.ObjectId;
  /** `_id` of the customer order. */
  orderId: string;
  orderDate: Date;
  shippingDate: Date | null;
  toAddress: string | null;
  fromAddress: string | null;
  price: number | null;
  orderType: AdminOrderType;
  shipmentStatus: ShipmentStatus;
  isDeleted: boolean;
  serviceName: string | null;
  orderData: CarrierOrderData;
  invoiced: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type AdminOrderDocument = HydratedDocument<AdminOrder>;

const adminOrderSchema = new Schema<AdminOrder>(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
    orderCreatorId: { type: Schema.Types.ObjectId, ref: 'Users' },
    orderId: { type: String, required: true, index: true },
    orderDate: { type: Date, default: Date.now },
    shippingDate: { type: Date, default: null },
    toAddress: { type: String, default: null },
    fromAddress: { type: String, default: null },
    price: { type: Number },
    orderType: { type: String, enum: ADMIN_ORDER_TYPES, default: 'SYSTEM' },
    shipmentStatus: { type: String, enum: SHIPMENT_STATUSES, default: 'ORDER_GENERATED' },
    isDeleted: { type: Boolean, default: false },
    serviceName: { type: String, default: null },
    orderData: { type: Schema.Types.Mixed, default: () => ({ shipments: [], events: [], rates: [] }) },
    invoiced: { type: Boolean, default: false },
  },
  { timestamps: true },
);

adminOrderSchema.index({ 'orderData.shipments.trackingCode': 1 });

export const AdminOrderModel = model<AdminOrder>('AdminOrders', adminOrderSchema);
