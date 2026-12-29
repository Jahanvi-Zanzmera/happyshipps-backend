import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import User from '../../models/userModel';

export const createUserController = async (req: Request, res: Response) => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const { userName, email, phoneNumber, password, role } = req.body;

    try {
        // Check if the user already exists
        const existingUser = await User.findOne({ $or: [{ email }, { phoneNumber }] });
        if (existingUser) {
            return res.status(400).json({ success: false, message: 'User with this email or phone number already exists.' });
        }

        // Hash the password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Create a new user
        const newUser = new User({
            userName,
            email,
            phoneNumber,
            password: hashedPassword,
            role,
            isVerified: true, // Set to true as admin is creating the user
            isAdminApproved: true, // Set to true as admin is creating the user
            isActive: true, // Set to true as admin is creating the user
        });

        const savedUser = await newUser.save();

        // Create a custom user object with only the required fields
        const userResponse = {
            id: savedUser._id,
            userName: savedUser.userName,
            email: savedUser.email,
            phoneNumber: savedUser.phoneNumber,
            role: savedUser.role
        };

        res.status(201).json({
            success: true,
            message: 'User created successfully by admin.',
            user: userResponse
        });
    } catch (error) {
        console.error('Error creating user:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error,
            data: [],
        });
    }
};
