import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Rate from '../../models/ratesModel';

export const getAllRates = async (req: Request, res: Response) => {
    // Validate the request
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    try {
        // Fetch all rates from the database, sorted by createdAt in descending order
        const rates = await Rate.find({})
            .sort({ createdAt: -1 })
            .lean();

        // Transform the response to rename _id to id and remove __v
        const transformedRates = rates.map(rate => {
            const { _id, __v, ...rest } = rate;
            return {
                id: _id,
                ...rest
            };
        });

        return res.status(200).json({
            success: true,
            message: 'Rates retrieved successfully',
            data: transformedRates
        });

    } catch (error) {
        console.error('Error creating rate:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: [],
            error: error,
        });
    }
};
