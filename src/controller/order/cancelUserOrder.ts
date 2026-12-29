import { Request, Response } from 'express';
import Order from '../../models/orderModel';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';

export const cancelUserOrder = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array()
        });
    }

    const { orderId } = req.params;

    // Ensure the user is authenticated
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;

    try {
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        // Check if the order belongs to the authenticated user
        // if (order.userId.toString() !== userId) {
        //     return res.status(403).json({
        //         success: false,
        //         message: 'You are not authorized to cancel this order',
        //         data: []
        //     });
        // }

        // Update the order status to 'CANCELLED'
        order.shipmentStatus = 'CANCELLED';
        await order.save();

        return res.status(200).json({
            success: true,
            message: 'Order cancelled successfully',
            data: []
        });
    } catch (error) {
        console.error('Error canceling order:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
}