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
}).single('image'); // 'image' is the field name in form-data

export const updateRate = async (req: Request, res: Response) => {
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
        const { rateId, ...updateData } = JSON.parse(req.body.data); // Parse JSON data from form-data

        let imageUrl;
        if (req.file) {
            const key = `rates/${rateId}/${Date.now()}-${req.file.originalname}`;
            imageUrl = await uploadToS3(req.file.buffer, key);
            updateData.imageUrl = imageUrl; // Add image URL to update data
        }

        const updatedRate = await Rate.findByIdAndUpdate(
            rateId,
            { $set: updateData },
            { new: true, runValidators: true }
        );

        if (!updatedRate) {
            return res.status(404).json({
                success: false,
                message: 'Rate not found',
                data: null
            });
        }

        const rateObject = updatedRate.toObject();
        const { _id, ...rest } = rateObject;

        res.status(200).json({
            success: true,
            message: 'Rate updated successfully',
            data: {
                id: _id,
                ...rest,
                imageUrl: imageUrl || rest.imageUrl // Include image URL in response
            }
        });
    } catch (error) {
        console.error('Error updating rate:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: [],
            error: error
        });
    }
};