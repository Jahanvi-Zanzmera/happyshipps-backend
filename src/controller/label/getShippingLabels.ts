import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import AdminOrder from '../../models/adminOrderModel';

export const getShippingLabels = async (req: Request, res: Response) => {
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
        return res.status(401).json({
            success: false,
            message: 'Unauthorized',
            data: []
        });
    }

    const { orderIds } = req.body;

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid or empty orderIds array',
            data: []
        });
    }

    try {
        // Use the custom orderIds directly in the query
        const orders = await AdminOrder.find({ orderId: { $in: orderIds } });

        if (orders.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No orders found',
                data: []
            });
        }

        const labelData = orders.map(order => {
            const shipment = order.orderData?.shipments?.[0];
            return {
                orderId: order.orderId,
                labelUrl: shipment?.postageLabel?.labelUrl || null,
                trackingCode: shipment?.trackingCode || null
            };
        });

        return res.status(200).json({
            success: true,
            message: 'Shipment labels fetched successfully',
            data: labelData
        });

    } catch (error) {
        console.error('Error get shipping labels:', error);
        return res.status(500).json({
            success: false,
            message: 'Unable to fetch shipment labels',
            data: [],
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};