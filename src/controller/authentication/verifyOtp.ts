import { Request, Response } from 'express';
import User from '../../models/userModel';
import { verifyOtp } from '../../service/otpless/otplessService';
import UserSecret from '../../models/userSecretModel';

export const verifyOtpController = async (req: Request, res: Response) => {
    const { email, emailOtp } = req.body;
    try {
        // Find the user by email
        const user = await User.findOne({ email });
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // Fetch emailOrderId from UserSecret
        const userSecret = await UserSecret.findOne({ userId: user._id });
        if (!userSecret || !userSecret.secretValue) {
            return res.status(400).json({ success: false, message: 'Email OTP not requested' });
        }

        // Verify OTP for email
        const emailVerifyResult = await verifyOtp(email, emailOtp, userSecret.secretValue, 'EMAIL');

        // Check if the OTP verification was successful
        const isEmailVerified = emailVerifyResult?.isOTPVerified;

        if (isEmailVerified) {
            user.isVerified = true;
            await user.save();
            res.status(200).json({
                success: true,
                message: 'OTP verified successfully. User is now verified.',
                data:[]
            });
        } else {
            res.status(400).json({
                success: false,
                message: 'OTP verification failed. Ensure OTP is correct.',
                data:[]
            });
        }

    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'Error verifying OTP' });
    }
};
