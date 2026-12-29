import { Request, Response } from 'express';
import User from '../../models/userModel';
import { notifyUserOfApproval } from '../../middleware/utils/notifyUserOfApproval';
import { validationResult } from 'express-validator';

export const approveUserController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const { userId } = req.params;
    const isApproved = req.body.isApproved === 'true';

    try {
        const updateFields = {
            isAdminApproved: isApproved,
            isVerified: isApproved,
            isActive: isApproved
        };

        const user = await User.findByIdAndUpdate(
            userId,
            updateFields,
            { new: true, runValidators: true }
        );

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        if (isApproved) {
            // Consider moving this to a background job for better performance
            notifyUserOfApproval(user).catch(err => console.error('Failed to notify user:', err));
        }

        const message = isApproved ? 'User approved successfully' : 'User declined successfully';
        res.status(200).json({
            success: true,
            message: message,
            data: {
                userId: user._id
            }
        });

    } catch (error) {
        console.error('Error processing user approval or decline:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
};