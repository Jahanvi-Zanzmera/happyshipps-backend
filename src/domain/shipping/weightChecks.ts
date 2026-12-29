import { OrderModel } from '../../models/orderModel';
import { WeightDiscrepancyModel } from '../../models/weightDiscrepancyModel';
import type { AuthUser } from '../../types/auth';
import { assertCanAccessOrder } from '../../utils/access';
import { notFound } from '../../utils/appError';
import { renameId } from '../../utils/documents';
import { runInTransaction } from '../../utils/transaction';
import { dimensionalWeightKg } from './internal/weight';
import type { MeasuredParcel, ResolvedDiscrepancy, WeightCheck } from './shipping.types';

/** Compares the declared weight with the measured parcel and opens a discrepancy when they differ. */
export const checkWeight = async (
  orderId: string,
  requester: AuthUser,
  { appliedWeight, dimension }: MeasuredParcel,
): Promise<WeightCheck> => {
  const order = await OrderModel.findById(orderId).select('userId').lean();
  if (!order) throw notFound('Order not found');
  assertCanAccessOrder(requester, order);

  const actualWeight = dimensionalWeightKg(dimension);
  if (appliedWeight === actualWeight) {
    return {
      hasDiscrepancy: false,
      message: 'No weight discrepancy found. Shipping weights are consistent.',
      data: [],
    };
  }

  const isNew = await runInTransaction(async (session) => {
    const existing = await WeightDiscrepancyModel.findOne({ orderId }).session(session);
    const discrepancy = existing ?? new WeightDiscrepancyModel({ orderId });
    discrepancy.set({
      expectedWeight: appliedWeight,
      actualWeight,
      discrepancy: Math.abs(appliedWeight - actualWeight),
      status: 'PENDING',
    });
    await discrepancy.save({ session });
    await OrderModel.updateOne({ _id: orderId }, { $set: { discrepancyStatus: 'PENDING' } }, { session });
    return !existing;
  });
  return {
    hasDiscrepancy: true,
    message: `Weight discrepancy ${isNew ? 'created' : 'updated'}: Expected Weight: ${appliedWeight}kg, Actual Weight: ${actualWeight}kg.`,
    data: { orderId, expectedWeight: appliedWeight, actualWeight, discrepancyStatus: 'PENDING' },
  };
};

/** Closes a discrepancy and adds the agreed charge to the order. */
export const resolveDiscrepancy = (orderId: string, charge: number): Promise<ResolvedDiscrepancy> =>
  runInTransaction(async (session) => {
    const discrepancy = await WeightDiscrepancyModel.findOne({ orderId }).session(session);
    if (!discrepancy) throw notFound('Weight discrepancy not found');
    discrepancy.set({ status: 'RESOLVED', resolutionDate: new Date() });
    await discrepancy.save({ session });
    await OrderModel.updateOne(
      { _id: orderId },
      { $set: { discrepancyStatus: 'RESOLVED', discrepancyCharge: charge } },
      { session },
    );
    return renameId(discrepancy.toObject());
  });
