import { Request, Response } from 'express';
import Order from '../../models/orderModel';
import AdminOrder from '../../models/adminOrderModel';
import { JwtPayload } from 'jsonwebtoken';

export const getAllOrderStatController = async (req: Request, res: Response) => {
    try {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Unauthorized' });
        }
        const userId = (req.user as JwtPayload).userId;

        const orders = await Order.find({ userId });
        const totalOrders = orders.length;
        const pendingOrders = orders.filter((order) => order.shipmentStatus === 'PENDING').length;
        
        // Get admin orders for the user
        const adminOrders = await AdminOrder.find({ userId });
        const approvedOrders = adminOrders.filter((order) => order.shipmentStatus !== 'PENDING').length;

        res.status(200).json({
            success: true,
            message: 'User order statistics fetched successfully',
            data: {
                totalOrders,
                pendingOrders,
                approvedOrders,
            }
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: 'Error fetching order statistics',
            data: []
        });
    }
};



