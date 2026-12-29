import { Request, Response } from 'express';
import User from '../../models/userModel';
import { JwtPayload } from 'jsonwebtoken';

export const getLoginUserController = async (req: Request, res: Response) => {
    // Check if user is authenticated
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized',
            data: []
        });
    }

    const userId = (req.user as JwtPayload).userId;

    try {
        const user = await User.findById(userId).select('_id userName email phoneNumber role shipmentPerDay createdAt updatedAt').lean();
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
                data: []
            });
        }

        // Transform _id to id and ensure role is lowercase
        const userWithId = {
            ...user,
            id: user._id,
            role: user.role,
            _id: undefined
        };

        res.status(200).json({
            success: true,
            message: 'User fetched successfully',
            data: userWithId
        });
    } catch (error) {
        console.error('Error fetching user:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
}