import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

/** A price quoted for an order. Carrier quotes use strings for amounts, catalogue quotes use numbers. */
export interface QuotedRate {
  id: string;
  mode: string;
  provider: string;
  service: string;
  rate: string | number;
  currency: string;
  retailRate: string | number;
  retailCurrency: string;
  listRate: string | number;
  listCurrency: string;
  estimatedDays: string | number | null;
  deliveryDate: string | null;
  shipmentId?: string;
  carrierAccountId?: string;
  signatureRate?: number;
  imageUrl?: string | null;
}

export interface ShippingRate {
  _id: Types.ObjectId;
  orderId: string;
  /** Quotes grouped by source. */
  rates: Record<string, QuotedRate[]>;
  selectedRate?: { service?: string; rateId?: string };
  createdAt: Date;
  updatedAt: Date;
}

export type ShippingRateDocument = HydratedDocument<ShippingRate>;

const shippingRateSchema = new Schema<ShippingRate>(
  {
    orderId: { type: String, required: true, index: true },
    rates: { type: Schema.Types.Mixed, default: {} },
    selectedRate: { service: String, rateId: String },
  },
  { timestamps: true },
);

export const ShippingRateModel = model<ShippingRate>('ShippingRate', shippingRateSchema);
