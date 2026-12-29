import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import UserModel from '../../models/userModel';
import { generateResetToken } from '../../middleware/utils/generateResetToken';
import { sendEmail } from '../../middleware/utils/sendEmail';

export const forgotPasswordController = async (req: Request, res: Response) => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const { email } = req.body;

    try {
        const user = await UserModel.findOne({ email }).lean().exec(); // Optimize query with lean()

        if (!user) {
            return res.status(404).json({ 
                success: false,
                message: 'User not found',
                data: []
            });
        }

        // Generate reset token and expiration
        const resetToken = generateResetToken();
        const resetTokenExpires = new Date(Date.now() + 3600000); // 1 hour

        // Update user data in parallel with email sending
        const updateUser = UserModel.updateOne(
            { _id: user._id },
            {
                $set: {
                    resetPasswordToken: resetToken,
                    resetPasswordExpires: resetTokenExpires,
                }
            }
        ).exec();

        const resetUrl = `https://app.happyshipps.in/reset-password?token=${resetToken}?email=${email}`;
        const sendResetEmail = sendEmail(
            email,
            'Password Reset Request',
            `${resetUrl}`
        );

        // Await both the email and user update in parallel
        await Promise.all([updateUser, sendResetEmail]);

        res.status(200).json({
            success: true,
            message: `Password reset link has been sent to your email`,
            data: []
        });
    } catch (error) {
        console.error('Error in forgotPasswordController:', error);
        res.status(500).json({
            success: false,
            message: 'Server error',
            data: []
        });
    }
};
