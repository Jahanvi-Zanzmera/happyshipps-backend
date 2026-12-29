import { BillingModel } from '../../models/billingModel';
import { UserModel } from '../../models/userModel';
import { badRequest, notFound } from '../../utils/appError';
import { renameId } from '../../utils/documents';
import { runInTransaction } from '../../utils/transaction';
import type { PaymentInput, PaymentResult } from './billing.types';
import { billStatus } from './internal/billAmounts';

/** Books a payment on a bill. In a transaction, so two payments at once cannot overwrite each other. */
export const recordPayment = ({
  userId,
  billId,
  amount,
  receivedAt,
  paymentMode,
}: PaymentInput): Promise<PaymentResult> =>
  runInTransaction(async (session) => {
    if (!(await UserModel.exists({ _id: userId }).session(session))) throw notFound('User not found');
    const bill = await BillingModel.findOne({ _id: billId, userId }).select('-services._id').session(session);
    if (!bill) throw notFound('Bill not found');
    if (bill.status === 'PAID') {
      const { status, paidAmount, payableAmount } = bill;
      throw badRequest('This bill is already fully paid', { data: { billStatus: status, paidAmount, payableAmount } });
    }
    if (amount > bill.payableAmount - bill.paidAmount) {
      throw badRequest('Amount received exceeds the remaining payable amount');
    }

    if (amount > 0) {
      const paidAmount = bill.paidAmount + amount;
      const pendingAmount = bill.payableAmount - paidAmount;
      const payment = {
        amount,
        date: receivedAt ? new Date(receivedAt) : new Date(),
        paymentMode: paymentMode ?? null,
      };
      await BillingModel.updateOne(
        { _id: billId },
        {
          $set: { paidAmount, pendingAmount, status: billStatus(paidAmount, bill.payableAmount) },
          $inc: { amountReceived: amount },
          $push: { paymentHistory: payment },
        },
        { session, runValidators: true },
      );
    }
    const updated = await BillingModel.findById(billId).select('-services._id').session(session).lean();
    if (!updated) throw notFound('Bill not found');
    return {
      bills: [renameId(updated)],
      totalPaid: amount,
      totalPending: updated.payableAmount - updated.paidAmount,
    };
  });
