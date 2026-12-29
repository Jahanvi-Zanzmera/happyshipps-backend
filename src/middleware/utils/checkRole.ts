import { Request, Response, NextFunction } from 'express';
import User from '../../models/userModel';

const roles:any = {
    admin: ['manageUsers', 'manageRoles', 'viewReports'],
    user: ['viewOwnData'],
    aggregator: ['manageShipments', 'viewShipments'],
    deliveryMan: ['updateDeliveryStatus']
};

export const checkRole = (requiredPermission: string) => {
    return async (req: Request, res: Response, next: NextFunction) => {
        try {
            const user = await User.findById(req?.user?.id);
            if (!user) {
                return res.status(404).json({ message: 'User not found' });
            }

            if (roles[user?.role].includes(requiredPermission)) {
                next();

            } else {
                res.status(403).json({ message: 'Forbidden' });
            }
        } catch (error) {
            console.error('Error checking role:', error);
            res.status(500).json({ message: 'Internal server error' });
        }
    };
};

