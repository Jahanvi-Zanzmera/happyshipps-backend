import { Schema, model, type HydratedDocument, type Types } from 'mongoose';

export interface RateDetail {
  rate: number;
  signatureRate: number;
  estimatedDays: string;
  status: boolean;
  country: string[];
  category: Types.ObjectId[];
  currency: 'USD' | 'INR';
}

/** A carrier service offered to customers, with its price per destination and category. */
export interface Rate {
  _id: Types.ObjectId;
  service: string;
  carrier: string;
  rateDetails: RateDetail[];
  imageUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type RateDocument = HydratedDocument<Rate>;

const rateDetailSchema = new Schema<RateDetail>({
  rate: { type: Number, required: true, min: [0, 'Rate must be a positive number'] },
  signatureRate: { type: Number, required: true, min: [0, 'Signature Rate must be a positive number'] },
  estimatedDays: { type: String, required: true },
  status: { type: Boolean, default: true },
  country: { type: [String], required: true },
  category: [{ type: Schema.Types.ObjectId, ref: 'Product', required: true }],
  currency: { type: String, required: true, enum: ['USD', 'INR'], default: 'INR' },
});

const rateSchema = new Schema<Rate>(
  {
    service: { type: String, required: true, trim: true },
    carrier: { type: String, required: true, trim: true },
    rateDetails: [rateDetailSchema],
    imageUrl: { type: String },
  },
  { timestamps: true },
);

export const RateModel = model<Rate>('Rate', rateSchema);
