import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Rate from '../../models/ratesModel';

export const deleteRates = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    const { ids } = req.body;

    try {
        const deletedRates = await Rate.deleteMany({ _id: { $in: ids } });

        if (deletedRates.deletedCount === 0) {
            return res.status(404).json({
                success: false,
                message: 'No rates found to delete',
                data:[]
            });
        }

        res.status(200).json({
            success: true,
            message: 'Rates deleted successfully',
            data: deletedRates,
        });
    } catch (error) {
        console.error('Error deleting rates:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error,
            data:[]
        });
    }
};
