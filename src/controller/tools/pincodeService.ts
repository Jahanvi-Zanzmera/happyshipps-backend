import { Request, Response } from 'express';


interface Rate {
    mode: string;
    id: string;
    provider: 'USPS';
    service: string;
    rate: string;
    currency: 'INR';
    retailRate: string;
    retailCurrency: 'INR';
    listRate: string;
    listCurrency: 'INR';
    estimatedDays: number | null;
    deliveryDate: string | null;

}

const predefinedRates: { [key: string]: { rate: number, regex: RegExp } } = {
    'Priority Mail': { rate: 1300, regex: /^Priority Mail$/i },
    'Ground Advantage': { rate: 540, regex: /^Ground\s*Advantage$/i },
    'First-Class Mail': { rate: 2000, regex: /^First-Class Mail$/i }
};

export const pincodeService = async (req: Request, res: Response) => {
    try {
        const { country } = req.query;

        if (!country) {
            return res.status(400).json({
                success: false,
                message: 'Country is required',
                data: []
            });
        }

        const rates: Rate[] = Object.entries(predefinedRates).map(([service, { rate }]) => ({
            mode: 'USPS',
            id: service.toLowerCase().replace(/\s+/g, '_'),
            provider: 'USPS',
            service,
            rate: rate.toString(),
            currency: 'INR',
            retailRate: rate.toString(),
            retailCurrency: 'INR',
            listRate: rate.toString(),
            listCurrency: 'INR',
            estimatedDays: Math.floor(Math.random() * (6 - 3 + 1)) + 3,
            deliveryDate: null,
            "provider_image_75": "https://shippo-static.s3.amazonaws.com/providers/75/USPS.png",
            "provider_image_200": "https://shippo-static.s3.amazonaws.com/providers/200/USPS.png",
            "provider_image_100": "https://shippo-static.s3.amazonaws.com/providers/100/USPS.png"
        }));

        res.status(200).json({
            success: true,
            message: 'Shipping rates fetched successfully',
            data: rates
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'No shipping rates available for this order',
            error: (error as Error).message,
            data: []
        });
    }
};