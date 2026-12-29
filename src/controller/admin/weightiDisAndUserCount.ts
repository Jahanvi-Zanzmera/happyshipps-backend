import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import WeightDiscrepancy from '../../models/WeightDiscrepancyModel';
import User from '../../models/userModel';

export const weightiDisAndUserCount = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    try {
        // Get count of pending weight discrepancies
        const pendingWeightDiscrepancies = await WeightDiscrepancy.countDocuments({
            status: 'PENDING'
        });

        // Get count of non-admin approved users
        const nonApprovedUsers = await User.countDocuments({
            isAdminApproved: false,
            isVerified: true,
            isDeleted: false // Excluding deleted users
        });

        res.status(200).json({
            success: true,
            message: 'Counts fetched successfully',
            data: {
                pendingWeightDiscrepancies,
                nonApprovedUsers
            }
        });
    } catch (error) {
        console.error('Error updating user status:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error,
            data: []
        });
    }
};