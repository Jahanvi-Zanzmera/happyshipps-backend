import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { BILL_STATUSES, type BillStatus } from '../constants/statuses';

export interface Payment {
  date: Date;
  amount: number;
  paymentMode?: string | null;
}

export interface BillService {
  serviceName: string;
  carrier: string;
  totalAmount: number;
  count: number;
}

export interface Bill {
  _id: string;
  userId: Types.ObjectId;
  billingPeriod: { from: Date; to: Date };
  billingDate: Date;
  dueDate: Date;
  services: BillService[];
  /** Ids of the customer orders on the bill. */
  orders: string[];
  totalAmount: number;
  status: BillStatus;
  amountReceived: number;
  payableAmount: number;
  totalFreightCharge: number;
  paidAmount: number;
  pendingAmount: number;
  paymentHistory: Payment[];
  pdfUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type BillDocument = HydratedDocument<Bill>;

const amount = { type: Number, required: true, min: 0, default: 0 };

const billingSchema = new Schema<Bill>(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
    billingPeriod: {
      from: { type: Date, required: true },
      to: { type: Date, required: true },
    },
    billingDate: { type: Date, default: Date.now, required: true },
    dueDate: { type: Date, required: true },
    services: [{ serviceName: String, carrier: String, totalAmount: Number, count: Number }],
    orders: { type: [String], default: [], index: true },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: BILL_STATUSES, default: 'UNPAID' },
    amountReceived: amount,
    payableAmount: amount,
    totalFreightCharge: amount,
    paidAmount: amount,
    pendingAmount: { type: Number, min: 0, default: 0 },
    paymentHistory: [
      {
        date: { type: Date, required: true },
        amount: { type: Number, required: true, min: 0 },
        paymentMode: { type: String, default: null },
      },
    ],
    pdfUrl: { type: String, default: null },
  },
  { timestamps: true },
);

export const BillingModel = model<Bill>('Billing', billingSchema);
