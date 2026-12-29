import { Request, Response } from 'express';
import User from '../../models/userModel';
import bcrypt from 'bcryptjs';
import { JwtPayload } from 'jsonwebtoken';

export const changePasswordController = async (req: Request, res: Response) => {
    // Check if user is authenticated

    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
        return res.status(400).json({ message: 'Old password and new password are required' });
    }

    try {
        const user = await User.findById(userId);
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }

        const isMatch = await bcrypt.compare(oldPassword, user.password);
        if (!isMatch) {
            return res.status(400).json({ message: 'Incorrect old password' });
        }

        // Hash the new password and save it
        user.password = await bcrypt.hash(newPassword, 10);

        // Ensure tokenVersion is initialized before incrementing
        user.tokenVersion = (user.tokenVersion ?? 0) + 1;

        await user.save();

        res.status(200).json({
            success: true,
            message: 'Password changed successfully. All sessions have been logged out.',
            data: []
        });
    } catch (error) {
        console.error('Error changing password:', error);
        res.status(500).json({
            success: false,
            message: 'Error changing password',
            data: []
        });
    }
};
