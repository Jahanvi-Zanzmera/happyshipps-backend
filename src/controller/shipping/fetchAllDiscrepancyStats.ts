import { Request, Response } from 'express';
import WeightDiscrepancy from '../../models/WeightDiscrepancyModel';

export const fetchAllDiscrepancyStats = async (req: Request, res: Response) => {
    try {
        // Get total count of discrepancies
        const totalDiscrepancy = await WeightDiscrepancy.countDocuments();

        // Get count of pending discrepancies
        const pendingDiscrepancy = await WeightDiscrepancy.countDocuments({ status: 'PENDING' });

        // Get count of resolved discrepancies
        const resolvedDiscrepancy = await WeightDiscrepancy.countDocuments({ status: 'RESOLVED' });

        res.status(200).json({
            success: true,
            message: 'Discrepancy statistics fetched successfully',
            data: {
                totalDiscrepancy,
                pendingDiscrepancy,
                resolvedDiscrepancy,
            }
        });
    } catch (error) {
        console.error('Error fetching discrepancy statistics:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : String(error),
            data: {
                totalDiscrepancy: 0,
                pendingDiscrepancy: 0,
                resolvedDiscrepancy: 0,
            }
        });
    }
};



