import { Request, Response } from 'express';
import { sendOtp } from '../../service/otpless/otplessService';
import User from '../../models/userModel';
import UserSecret from '../../models/userSecretModel';

export const resendOtpController = async (req: Request, res: Response) => {
    const { email } = req.body;

    if (!email) {
        return res.status(400).json({ success: false, message: 'Email is required' });
    }

    try {
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const result = await sendOtp(email, 'EMAIL');

        // Store or update emailOrderId in UserSecret
        await UserSecret.findOneAndUpdate(
            { userId: user._id },
            { $set: { secretValue: result.orderId } },
            { upsert: true, new: true }
        );

        res.status(200).json({
            success: true,
            message: 'OTP resent successfully.',
            data: []
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: 'Error resending OTP',
            data: []
        });
    }
};
