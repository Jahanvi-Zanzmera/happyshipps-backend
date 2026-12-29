import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import User from '../../models/userModel';

export const updateUserStatusController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const { userId, isActive } = req.body;

    try {
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ 
                success: false,
                message: 'User not found',
                data:[] 
            });
        }

        user.isActive = isActive;
        await user.save();

        res.status(200).json({
            success: true,
            message: `User has been ${isActive ? 'activated' : 'deactivated'}`,
            data:[
                {
                    userId: user._id,
                    email: user.email,
                    userName: user.userName,
                    phoneNumber: user.phoneNumber,
                    role: user.role,
                    isActive: user.isActive
                }
            ] 
        });
    } catch (error) {
        console.error('Error updating user status:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error,
            data:[] 
        });
    }
};
