import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';
import { validationResult } from 'express-validator';

export const manifestOrders = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const { orderIds } = req.body;

        if (!Array.isArray(orderIds) || orderIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid or empty orderIds array',
                data: []
            });
        }

        // First, find orders with the specified orderIds and shipmentStatus 'ORDER_GENERATED'
        const eligibleOrders = await AdminOrder.find({
            orderId: { $in: orderIds },
            shipmentStatus: 'ORDER_GENERATED'
        });

        if (eligibleOrders.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No eligible orders found with ORDER_GENERATED status',
                data: []
            });
        }

        const eligibleOrderIds = eligibleOrders.map(order => order.orderId);

        // Update the status of the eligible orders to "MANIFEST"
        const updateResult = await AdminOrder.updateMany(
            { orderId: { $in: eligibleOrderIds } },
            { $set: { shipmentStatus: 'MANIFEST' } }
        );

        // Fetch the updated order details, excluding _id
        const updatedOrders = await AdminOrder.find(
            { orderId: { $in: eligibleOrderIds } },
            { _id: 0 }
        );

        res.status(200).json({
            success: true,
            message: 'Eligible orders updated to MANIFEST status successfully',
            data: {
                updatedCount: updateResult.modifiedCount,
                totalOrdersRequested: orderIds.length,
                eligibleOrdersUpdated: eligibleOrderIds.length,
                updatedOrders: updatedOrders
            },
        });
    } catch (error) {
        console.error('Error updating orders:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating orders',
            error: error,
            data: []
        });
    }
};