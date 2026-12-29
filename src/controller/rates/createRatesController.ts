import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Rate from '../../models/ratesModel';
import { uploadToS3 } from '../../service/aws/s3Service';
import multer from 'multer';

// Configure multer for memory storage
const storage = multer.memoryStorage();
const upload = multer({
    storage,
    limits: {
        fileSize: 5 * 1024 * 1024, // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('image/')) {
            cb(null, true);
        } else {
            cb(new Error('Only images are allowed'));
        }
    }
}).single('image');

export const createRate = async (req: Request, res: Response) => {
    // Handle file upload using Promise
    await new Promise<void>((resolve, reject) => {
        upload(req, res, (err) => {
            if (err) reject(err);
            else resolve();
        });
    });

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
        // Parse the JSON data from form-data
        const ratesData = JSON.parse(req.body.data);
        const dataArray = Array.isArray(ratesData) ? ratesData : [ratesData];

        const savedRates = await Promise.all(
            dataArray.map(async (rateData) => {
                let imageUrl;
                if (req.file) {
                    // Generate a unique key for S3
                    const key = `rates/${Date.now()}-${req.file.originalname}`;
                    imageUrl = await uploadToS3(req.file.buffer, key);
                }

                const newRate = new Rate({
                    service: rateData.service,
                    carrier: rateData.carrier,
                    rateDetails: rateData.rateDetails,
                    imageUrl: imageUrl // Add image URL to rate data
                });

                const savedRate = await newRate.save();
                const rateObject = savedRate.toObject();

                const { _id, ...rest } = rateObject;
                return { id: _id, ...rest };
            })
        );

        res.status(201).json({
            success: true,
            message: 'Rates created successfully',
            data: savedRates
        });
    } catch (error) {
        console.error('Error creating rates:', error);

        // Handle specific known errors
        if (error instanceof SyntaxError) {
            return res.status(400).json({
                success: false,
                message: 'Invalid JSON data format',
                data: [],
                error: error.message
            });
        }

        if (error instanceof multer.MulterError) {
            return res.status(400).json({
                success: false,
                message: 'File upload error',
                data: [],
                error: error.message
            });
        }

        // Generic error handler
        res.status(500).json({
            success: false,
            message: error instanceof Error ? error.message : 'An unexpected error occurred',
            data: [],
            error: error instanceof Error ? error.message : String(error)
        });
    }
};
