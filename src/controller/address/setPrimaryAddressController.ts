import { Request, Response } from 'express';
import Address from '../../models/addressModel';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';


export const setPrimaryAddressController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }


    const { isPrimary, addressId } = req.body;

    // Check if user is authenticated
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized'
        });
    }

    try {
        const userId = (req.user as JwtPayload).userId;

        if (isPrimary) {
            // First, set all user's addresses to non-primary
            await Address.updateMany(
                { userId },
                { isPrimary: false }
            );

            // Then set the selected address as primary
            const updatedAddress = await Address.findOneAndUpdate(
                { userId, serviceId: addressId },
                { isPrimary: true },
                { new: true }
            );

            if (!updatedAddress) {
                return res.status(404).json({
                    success: false,
                    message: 'Address not found',
                    data: []
                });
            }
        }

        res.status(200).json({
            success: true,
            message: 'Primary address set successfully',
            data: []
        });
    } catch (error) {
        console.error('Error updating address:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating address',
            errors: error,
            data: []
        });
    }
};