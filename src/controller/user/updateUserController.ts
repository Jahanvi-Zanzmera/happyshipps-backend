import { Request, Response } from 'express';
import User from '../../models/userModel';
import { JwtPayload } from 'jsonwebtoken';
import { Error as MongooseError } from 'mongoose';

export const updateUserController = async (req: Request, res: Response) => {
    // Check if user is authenticated
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;
    const updateData = req.body;

    // Check if updateData is empty
    if (Object.keys(updateData).length === 0) {
        return res.status(400).json({ message: 'No update data provided' });
    }

    const allowedFields = ['userName', 'phoneNumber', 'shipmentPerDay'];

    try {
        // Find the user by ID
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({ 
                success: false,
                message: 'User not found',
                data: []
             });

        }

        // Update only the allowed fields
        for (const key of allowedFields) {
            if (updateData.hasOwnProperty(key)) {
                user.set(key, updateData[key]);
            }
        }

        // Save the updated user
        const updatedUser = await user.save();

        // Create an object with only the updated fields
        const updatedFields = allowedFields.reduce<Record<string, any>>((acc, field) => {
            if (updateData.hasOwnProperty(field)) {
                acc[field] = updatedUser[field as keyof typeof updatedUser];
            }
            return acc;
        }, {});

        // Add the user ID to the response
        updatedFields.id = updatedUser._id;

        res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: updatedFields,
        });
    } catch (error) {
        console.error('Error updating user:', error);
        
        if (error instanceof MongooseError.ValidationError) {
            // Handle validation errors
            const validationErrors = Object.values(error.errors).map(err => err.message);
            return res.status(400).json({
                success: false,
                message: 'Validation error',
                errors: validationErrors,
                data: []
            });
        } else if (error instanceof MongooseError.CastError) {
            // Handle cast errors (e.g., invalid ObjectId)
            return res.status(400).json({
                success: false,
                message: 'Invalid data format',
                error: error.message,
                data: []
            });
        }  else {
            // Handle other types of errors
            return res.status(500).json({
                success: false,
                message: 'Error updating user',
                error: (error as any) instanceof Error ? (error as any).message : 'Unknown error occurred',
                data: []
            });
        }
    }
};
