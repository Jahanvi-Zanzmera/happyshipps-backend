import { Request, Response } from 'express';
import Order from '../../models/orderModel';
import { validationResult } from 'express-validator';
import { JwtPayload } from 'jsonwebtoken';

// Controller to delete an order
export const deleteOrderController = async (req: Request, res: Response) => {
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

        // Check if order exists
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found'
            });
        }

        // Check if the order belongs to the user
        if (!order.userId.equals(userId)) {
            return res.status(403).json({
                success: false,
                message: 'Not authorized to delete this order',
                data: []
            });
        }

        // Update the isDeleted flag
        order.isDeleted = true;
        await order.save();

        res.status(200).json({
            success: true,
            message: 'Order marked as deleted successfully',
            data: [
                {
                    orderId: order._id,
                    isDeleted: order.isDeleted
                }
            ]
        });
    } catch (error) {
        console.error('Error marking order as deleted:', error);
        res.status(500).json({
            success: false,
            message: 'Error marking order as deleted',
            data: [],
        });
    }
};
