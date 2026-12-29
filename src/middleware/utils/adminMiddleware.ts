
import { Request, Response, NextFunction } from 'express';

export const isAdmin = (req: Request, res: Response, next: NextFunction) => {
    const userRole = req?.user?.role;
    try {

        if (userRole !== 'ADMIN') {
            return res.status(403).json({
                success: false,
                message: 'Access denied. Admins only.',
                data: []
            });
        }

        next();
    } catch (error) {
        console.error('Error in admin middleware:', error);
        res.sendStatus(500);
    }


};
