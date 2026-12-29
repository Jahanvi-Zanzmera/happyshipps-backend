import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import {
  DISCREPANCY_STATUSES,
  PICKUP_STATUSES,
  SHIPMENT_STATUSES,
  type DiscrepancyStatus,
  type PickupStatus,
  type ShipmentStatus,
} from '../constants/statuses';

export interface OrderContents {
  items: string[];
  category?: string;
  quantity?: number;
  price?: number;
  SKU?: string;
  HSNCode?: string;
  weight?: number;
}

export interface PackageDimension {
  length: number;
  width: number;
  height: number;
  weight: number;
}

/** An order as placed by, or for, a customer. */
export interface Order {
  _id: string;
  userId: Types.ObjectId;
  toAddress: string | null;
  fromAddress: string | null;
  note: string | null;
  orderDate: Date;
  shippingDate: Date | null;
  price: number;
  shipments: OrderContents;
  packageDimension: PackageDimension;
  shipmentId: string | null;
  shipmentStatus: ShipmentStatus;
  discrepancyCharge: number;
  pickupStatus: PickupStatus;
  trackingNumber: string | null;
  isDeleted: boolean;
  serviceName: string | null;
  labelUrl: string | null;
  invoiced: boolean;
  isSignature: boolean;
  signatureCharge: number;
  discrepancyStatus: DiscrepancyStatus;
  billableWeight: number;
  consignee: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type OrderDocument = HydratedDocument<Order>;

const orderSchema = new Schema<Order>(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
    toAddress: { type: String, default: null },
    fromAddress: { type: String, default: null },
    note: { type: String, default: null },
    orderDate: { type: Date, default: Date.now },
    shippingDate: { type: Date, default: null },
    price: { type: Number, default: 0 },
    shipments: {
      items: [{ type: String }],
      category: { type: String },
      quantity: { type: Number },
      price: { type: Number },
      SKU: { type: String },
      HSNCode: { type: String },
      weight: { type: Number },
    },
    packageDimension: {
      length: { type: Number, default: 0 },
      width: { type: Number, default: 0 },
      height: { type: Number, default: 0 },
      weight: { type: Number, default: 0 },
    },
    shipmentId: { type: String, default: null },
    shipmentStatus: { type: String, enum: SHIPMENT_STATUSES, default: 'PENDING' },
    discrepancyCharge: { type: Number, default: 0 },
    pickupStatus: { type: String, enum: PICKUP_STATUSES, default: 'PENDING' },
    trackingNumber: { type: String, default: null },
    isDeleted: { type: Boolean, default: false },
    serviceName: { type: String, default: null },
    labelUrl: { type: String, default: null },
    invoiced: { type: Boolean, default: false },
    isSignature: { type: Boolean, default: false },
    signatureCharge: { type: Number, default: 0 },
    discrepancyStatus: { type: String, enum: DISCREPANCY_STATUSES, default: 'NO_DISCREPANCY' },
    billableWeight: {
      type: Number,
      required: [true, 'billable weight is required.'],
      min: [0, 'billable weight cannot be negative.'],
    },
    consignee: { type: String, default: null },
  },
  { timestamps: true },
);

export const OrderModel = model<Order>('Orders', orderSchema);
