import type { Types } from 'mongoose';
import type { BillStatus } from '../../constants/statuses';
import type { Bill, BillService, Payment } from '../../models/billingModel';
import type { PageInfo } from '../../utils/pagination';

export type BillingOutcome = 'SUCCESS' | 'SKIPPED' | 'FAILED';

export interface BillingDetail {
  userId: string;
  status: BillingOutcome;
  message: string;
}

export interface BillingRunOptions {
  /** Any day of the month to bill. Defaults to today. */
  date?: Date;
  /** How often customers whose bill failed are tried again. */
  retries: number;
}

export interface BillingRun {
  generationDate: string;
  usedDate: string;
  summary: {
    totalProcessed: number;
    successful: number;
    failed: number;
    skipped: number;
    retryAttempts: number;
  };
  details: BillingDetail[];
  /** Every failed attempt, including those that a retry made good. */
  failures?: BillingDetail[];
}

export interface PaymentInput {
  userId: string;
  billId: string;
  amount: number;
  receivedAt?: string;
  paymentMode?: string;
}

export type BillResponse = Omit<Bill, '_id'> & { id: string };

export interface PaymentResult {
  bills: BillResponse[];
  totalPaid: number;
  totalPending: number;
}

export interface BillAddress {
  name?: string;
  street1?: string;
  street2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
}

export interface BillParty {
  userId: Types.ObjectId;
  userName: string;
  email: string;
  phoneNumber: string;
}

export interface BilledOrder {
  orderId: string;
  orderDate: Date;
  trackingNumber: string | null;
  discrepancyCharge: number;
  signatureCharge: number;
  category?: string;
  quantity?: number;
  billableWeight: number;
  serviceName: string;
  carrier: string;
  amount: number;
  totalFreightCharge: number;
  consignee: string;
  country: string;
}

export interface BillListItem {
  billingPeriod: Bill['billingPeriod'];
  billId: string;
  billedTo: BillParty & { address: BillAddress | null };
  billedFrom: (BillParty & BillAddress) | null;
  orders: BilledOrder[];
  billingDate: Date;
  dueDate: Date;
  services: BillService[];
  totalAmount: number;
  status: BillStatus;
  amountReceived: number;
  payableAmount: number;
  totalFreightCharge: number;
  paidAmount: number;
  pendingAmount: number;
  /** Only in a customer's own list. */
  receiveDate?: Date;
  /** Only in the administrators' list. */
  paymentHistory?: Payment[];
}

export interface BillPage {
  bills: BillListItem[];
  pageInfo: PageInfo;
}

export interface BillFilter {
  status?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
  searchText?: string;
}

/** An order that was fulfilled elsewhere and enters the system already delivered or invoiced. */
export interface ImportedCharge {
  orderId: string;
  userId: string;
  orderDate: Date;
  price: number;
  carrier: string;
}

export interface ImportedBills {
  billsGenerated: number;
  errors: string[];
}
