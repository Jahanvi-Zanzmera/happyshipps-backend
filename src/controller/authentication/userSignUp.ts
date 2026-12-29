import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import User from '../../models/userModel';
import UserSecret from '../../models/userSecretModel';
import { EMAIL_ALREADY_EXISTS, PHONE_ALREADY_EXISTS, INTERNAL_SERVER_ERROR } from '../../middleware/constants/constants';
import { sendOtp } from '../../service/otpless/otplessService';
import { notifyAdminOfNewUser } from "../../middleware/utils/notifyAdminOfNewUser";

export const signUpUserController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: errors.array()
        });
    }

    const { userName, email, phoneNumber, password, role, addressId, websiteUrl, shipmentPerDay, businessType } = req.body;

    try {
        // Use Promise.all to handle parallel operations
        const [existingUserByEmail, existingUserByPhone] = await Promise.all([
            User.findOne({ email }).exec(),
            User.findOne({ phoneNumber }).exec()
        ]);

        if (existingUserByEmail) {
            return res.status(400).json({ success: false, message: EMAIL_ALREADY_EXISTS });
        }

        if (existingUserByPhone) {
            return res.status(400).json({ success: false, message: PHONE_ALREADY_EXISTS });
        }

        // Hash the password concurrently with sending OTP
        const [otpEmailResult, hashedPassword] = await Promise.all([
            sendOtp(email, 'EMAIL'),
            bcrypt.hash(password, 10)
        ]);

        // Create the new user
        const newUser = new User({
            userName,
            email,
            phoneNumber,
            password: hashedPassword,
            role,
            addressId,
            websiteUrl,
            shipmentPerDay,
            businessType,
            isVerified: false, // User is not verified until OTP is verified
            isAdminApproved: false // Admin approval pending
        });

        // Store emailOrderId in UserSecret
        const userSecret = new UserSecret({
            userId: newUser._id,
            secretKey: 'emailOrderId',
            secretValue: otpEmailResult.orderId
        });

        // Save user and userSecret concurrently
        await Promise.all([
            newUser.save(),
            userSecret.save()
        ]);

        // Notify admin asynchronously
        notifyAdminOfNewUser(newUser);

        res.status(201).json({
            success: true,
            message: "User registered successfully. Please verify the OTP sent to your email.",
            data: {
                email: newUser.email
            },
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ 
            success: false, 
            message: INTERNAL_SERVER_ERROR,
        });
    }
};
