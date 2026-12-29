import { Request, Response } from 'express';
import Order from '../../models/orderModel';
import { validationResult } from 'express-validator';

export const updateShipmentStatusController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array(),
            message: 'validation error',
            data: []
        });
    }

    const { orderId } = req.params;
    const { userId } = req.body;

    try {
        // Validate userId
        if (!userId) {
            return res.status(400).json({
                success: false,
                message: 'userId is required',
                data: []
            });
        }

        // Check if order exists
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        // Check if order belongs to the user
        if (order.userId.toString() !== userId) {
            return res.status(403).json({
                success: false,
                message: 'Order does not belong to this user',
                data: []
            });
        }

        // Check if order is already scanned (MANIFEST and PICKUP_DONE)
        if (order.shipmentStatus === 'MANIFEST' && order.pickupStatus === 'PICKUP_DONE') {
            return res.status(400).json({
                success: false,
                message: 'Parcel is already scanned',
                data: []
            });
        }

        // Check if shipmentId is present in the order
        if (!order.shipmentId) {
            return res.status(400).json({
                success: false,
                message: 'Shipment not created yet for this order. Please create a shipment first.',
                data: []
            });
        }

        // Update order shipmentStatus to "Manifest"
        order.shipmentStatus = 'MANIFEST';
        order.pickupStatus = 'PICKUP_DONE';
        const updatedOrder = await order.save();

        // Convert the order to a plain object and rename _id to id
        const orderObject = updatedOrder.toObject();
        orderObject.id = orderObject._id;
        delete orderObject._id;

        res.status(200).json({
            success: true,
            message: 'Order Manifest Successfully',
            data: orderObject
        });
    } catch (error) {
        console.error('Error updating shipment status:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating shipment status',
            data: [],
            error: error
        });
    }
};
