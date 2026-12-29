import AdminOrder from '../../models/adminOrderModel';
import { Request, Response } from 'express';
import Order from '../../models/orderModel';

export const cancelOrderForAdmin = async (req: Request, res: Response) => {
    const { orderId } = req.params;

    try {
        // Find and update both order models
        const [order, adminOrder] = await Promise.all([
            Order.findById(orderId),
            AdminOrder.findOne({ orderId: orderId })
        ]);

        if (!order || !adminOrder) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        // Update the status to 'CANCELLED' in both models
        order.shipmentStatus = 'CANCELLED';
        adminOrder.shipmentStatus = 'CANCELLED';

        // Save both updates
        await Promise.all([
            order.save(),
            adminOrder.save()
        ]);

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