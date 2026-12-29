import { UserModel } from '../models/userModel';
import { WeightDiscrepancyModel } from '../models/weightDiscrepancyModel';

/** Numbers behind the administrators' notification badges. */
export const getPendingCounts = async () => {
  const [pendingWeightDiscrepancies, nonApprovedUsers] = await Promise.all([
    WeightDiscrepancyModel.countDocuments({ status: 'PENDING' }),
    UserModel.countDocuments({ isAdminApproved: false, isVerified: true, isDeleted: false }),
  ]);
  return { pendingWeightDiscrepancies, nonApprovedUsers };
};
