import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import User from '../../models/userModel';
export const refreshTokenController = async (req: Request, res: Response) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
        return res.status(400).json({ message: 'Refresh token is required' });
    }

    try {
        // Verify the refresh token
        const payload = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET!);

        // Find user by ID
        const user = await User.findById((payload as any).userId);

        if (!user) {
            return res.status(401).json({ message: 'User not found' });
        }

        // Generate new tokens
        const newAccessToken = jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_ACCESS_SECRET!, { expiresIn: '1d' });
        const newRefreshToken = jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_REFRESH_SECRET!, { expiresIn: '7d' });

        res.status(200).json({
            success: true,
            data: { accessToken: newAccessToken, refreshToken: newRefreshToken }
        });

    } catch (error) {
        console.error('Error refreshing token:', error); // Log the error for debugging
        res.status(401).json({ message: 'Invalid refresh token' }); // Avoid sending detailed error info to client
    }
};
