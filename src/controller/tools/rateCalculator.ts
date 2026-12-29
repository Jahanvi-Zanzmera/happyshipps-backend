import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Rate from '../../models/ratesModel';
import mongoose from 'mongoose';

interface CommonRate {
    mode: string;
    id: string;
    provider: string;
    service: string;
    rate: number;
    currency: string;
    retailRate: number;
    retailCurrency: string;
    listRate: number;
    listCurrency: string;
    estimatedDays: string | null;
    deliveryDate: string | null;
    signatureRate?: number;
}

export const rateCalculator = async (req: Request, res: Response) => {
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
        const { country, category } = req.body;

        // Find all rates that match the country and category
        const availableRates = await Rate.find({
            'rateDetails': {
                $elemMatch: {
                    'country': country,
                    'status': true,
                    'category': new mongoose.Types.ObjectId(category)
                }
            }
        });

        console.log(availableRates);

        // Format rates for response
        const formattedRates: CommonRate[] = availableRates.flatMap(rate => {
            const matchingRateDetails = rate.rateDetails.filter(detail =>
                detail.country.includes(country) &&
                detail.status &&
                detail.category.some((cat: any) => cat.equals(new mongoose.Types.ObjectId(category)))
            );

            return matchingRateDetails.map(detail => ({
                mode: 'test',
                id: new mongoose.Types.ObjectId().toString(),
                provider: rate.carrier,
                service: rate.service,
                rate: detail.rate,
                currency: detail.currency,
                retailRate: detail.rate,
                retailCurrency: detail.currency,
                listRate: detail.rate,
                listCurrency: detail.currency,
                estimatedDays: detail.estimatedDays,
                deliveryDate: null,
                signatureRate: detail.signatureRate
            }));
        });

        if (formattedRates.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No shipping rates available for this destination and product category',
                data: []
            });
        }

        res.status(200).json({
            success: true,
            message: 'Rates fetched successfully',
            data: formattedRates
        });
    } catch (error) {
        console.error('Error calculating rates:', error);
        res.status(500).json({
            success: false,
            message: 'Error calculating rates',
            error: (error as Error).message,
            data: []
        });
    }
};