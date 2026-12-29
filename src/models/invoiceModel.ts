import { Schema, model, type Types } from 'mongoose';
import { INVOICE_STATUSES, type InvoiceStatus } from '../constants/statuses';

export interface Invoice {
  invoiceNo: string;
  invoiceDate: Date;
  orderId: string;
  orderDate: Date;
  awbNo: string;
  carrier: string;
  status: InvoiceStatus;
  billingWeight: number;
  totalFreightCharge: number;
  userId: Types.ObjectId;
}

const invoiceSchema = new Schema<Invoice>(
  {
    invoiceNo: { type: String, required: true, unique: true, trim: true },
    invoiceDate: { type: Date, required: true },
    orderId: { type: String, ref: 'Orders', required: true },
    orderDate: { type: Date, required: true },
    awbNo: { type: String, required: true, trim: true },
    carrier: { type: String, required: true, trim: true },
    status: { type: String, enum: INVOICE_STATUSES, required: true },
    billingWeight: { type: Number, required: true, min: 0 },
    totalFreightCharge: { type: Number, required: true, min: 0 },
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
  },
  { timestamps: true },
);

export const InvoiceModel = model<Invoice>('Invoice', invoiceSchema);
