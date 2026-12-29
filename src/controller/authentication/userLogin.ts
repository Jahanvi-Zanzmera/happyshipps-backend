import { Request, Response } from 'express';
import User from '../../models/userModel';
import { validationResult } from 'express-validator';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const signInUserController = async (req: Request, res: Response) => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const { email, password } = req.body;
    try {
        // Find user by email
        const user = await User.findOne({ email });

        if (!user || !await bcrypt.compare(password, user.password)) {
            return res.status(400).json({ 
                success: false,
                message: 'Invalid credentials',
                data:[]
             });

        }

        if (user?.role !== 'ADMIN' && (!user?.isVerified || !user?.isAdminApproved)) {
            return res.status(403).json({
                success: false,
                message: 'Your account is not yet approved. Please contact the admin for approval.',
                data:[]
            });
        }

        if (!user?.isActive) {
            return res.status(403).json({
                success: false,
                message: 'Your account has been deactivated for some reason. Please contact the service provider.',
                data:[]
            });
        }

        if (user?.isDeleted) {
            return res.status(403).json({
                success: false,
                message: 'Your account has been deleted for some reason. Please contact the service provider.',
                data:[]
            });
        }


    

        // Check if JWT secrets are defined
        const accessSecret = process.env.JWT_ACCESS_SECRET;
        const refreshSecret = process.env.JWT_REFRESH_SECRET;

        if (!accessSecret || !refreshSecret) {
            return console.error('JWT secrets are not defined')
        }

        const payload = {
            userId: user._id,
            role: user.role,
            tokenVersion: user.tokenVersion || 0
        };

        // Generate tokens
        const accessToken = jwt.sign(payload, accessSecret, { expiresIn: '1d' });
        const refreshToken = jwt.sign(payload, refreshSecret, { expiresIn: '7d' });

        res.status(200).json({
            success: true,
            message: 'Login successful',
            data: {
                accessToken,
                refreshToken,
                user: {
                    id: user._id,
                    userName: user.userName,
                    email: user.email,
                    phoneNumber: user.phoneNumber,
                    role: user.role
                }
            }

        });


    } catch (error) {
        console.error('Error during sign-in:', error); // Log the error for debugging
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data:[]
        });
    }

};
