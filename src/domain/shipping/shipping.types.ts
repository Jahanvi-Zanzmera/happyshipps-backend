import type { Types } from 'mongoose';
import type { DiscrepancyStatus } from '../../constants/statuses';
import type { AdminOrder } from '../../models/adminOrderModel';
import type { Order } from '../../models/orderModel';
import type { QuotedRate } from '../../models/shippingRateModel';
import type { WeightDiscrepancy } from '../../models/weightDiscrepancyModel';

export type WithId<T extends { _id: unknown }> = Omit<T, '_id'> & { id: T['_id'] };

export interface CustomerQuote {
  shippingRateId: Types.ObjectId;
  rates: QuotedRate[];
}

export interface CarrierErrors {
  easyPostError: string | null;
  shippoError: string | null;
}

export interface CarrierQuote {
  shippingRateId: Types.ObjectId;
  rates: Record<string, QuotedRate[]>;
  errors: CarrierErrors;
}

export interface CountryRate extends QuotedRate {
  provider_image_75: string;
  provider_image_100: string;
  provider_image_200: string;
}

export interface ServiceSelection {
  rateId: string;
  service: string;
  isSignature: boolean;
}

export interface SelectedService {
  order: WithId<Order> & { labelGenerationFailed?: true };
  selectedRate: { service: string; rateId: string; details: QuotedRate };
}

export interface LabelPurchase {
  orderId: string;
  rateId: string;
  /** Staff member who buys the label. */
  staffId: string;
}

export type PurchasedOrder = WithId<AdminOrder>;

export interface ParcelSize {
  length: number;
  width: number;
  height: number;
}

export interface MeasuredParcel {
  appliedWeight: number;
  dimension: ParcelSize;
}

export interface WeightCheck {
  hasDiscrepancy: boolean;
  message: string;
  data:
    | { orderId: string; expectedWeight: number; actualWeight: number; discrepancyStatus: DiscrepancyStatus }
    | never[];
}

export type ResolvedDiscrepancy = WithId<WeightDiscrepancy>;

export interface EasyPostEvent {
  description?: string;
  result?: { shipment_id?: string; status?: string };
  [key: string]: unknown;
}

export interface ShippoEvent {
  event?: string;
  data?: { tracking_number?: string; tracking_status?: string | { status?: string } | null };
  [key: string]: unknown;
}
