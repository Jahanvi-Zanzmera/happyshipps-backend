import { Request, Response, NextFunction } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import User from '../../models/userModel';

export const authenticateToken = async (req: Request, res: Response, next: NextFunction) => {
    const token = req.headers.authorization?.split(' ')[1];

    if (!token) {
        return res.status(401).json({
            success: false,
            message: 'No token provided'
        });
    }

    try {
        jwt.verify(token, process.env.JWT_ACCESS_SECRET!, async (err, decodedToken) => {
            if (err) {
                console.log('Token verification error:', err);
                return res.status(403).json({ message: 'Invalid token' });
            }

            const { userId } = decodedToken as JwtPayload;
            const user = await User.findById(userId);

            if (!user || !user.isActive || user.isDeleted) {
                return res.status(401).json({
                    success: false,
                    message: 'Account is deactivated or unauthorized'
                });
            }

            req.user = decodedToken as JwtPayload; // Attach the decoded token to the request
            next();
        });
    } catch (error) {
        console.error('Error in authenticateToken middleware:', error);
        res.status(500).json({ message: 'Internal Server Error' });
    }
};
