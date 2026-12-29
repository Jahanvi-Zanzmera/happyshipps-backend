import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';
import Order from '../../models/orderModel';
import Address from '../../models/addressModel';
import { validationResult } from 'express-validator';
import { JwtPayload } from 'jsonwebtoken';

function generateOrderId(): string {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_${randomDigits}`;
}

export const manualOrders = async (req: Request, res: Response) => {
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

    const orderCreatorId = (req.user as JwtPayload).userId;

    try {
        const { orderIds } = req.body;

        if (!Array.isArray(orderIds) || orderIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid or empty orderIds array',
                data: []
            });
        }

        // Fetch admin address
        const adminAddress = await Address.findOne({ 
            userId: orderCreatorId,
            addressType: 'PICKUP',
            isPrimary: true
        });

        if (!adminAddress) {
            return res.status(404).json({
                success: false,
                message: 'Admin pickup address not found',
                data: []
            });
        }

        // Fetch all existing orders
        const existingOrders = await Order.find({ _id: { $in: orderIds } });
        
        if (existingOrders.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No orders found',
                data: []
            });
        }

        // Create admin orders
        const adminOrders = existingOrders.map(order => ({
            _id: generateOrderId(),
            userId: order.userId,
            orderId: order._id,
            toAddress: order.toAddress,
            fromAddress: adminAddress.serviceId, // Use admin's address serviceId
            orderCreatorId,
            price: order.price,
            shipmentStatus: 'ORDER_GENERATED',
            orderType: 'MANUAL',
            serviceName: order.serviceName || 'EASYPOST',
            orderData: {
                shipments: [],
                events: [],
                rates: []
            }
        }));

        // Save all admin orders
        const savedOrders = await AdminOrder.insertMany(adminOrders);
        
        // Transform the response to rename _id to id
        const transformedOrders = savedOrders.map(order => {
            const orderObj = order.toObject();
            const { _id, ...rest } = orderObj;
            return {
                id: _id,
                ...rest
            };
        });

        res.status(200).json({
            success: true,
            message: 'Manual Orders Created Successfully',
            data: transformedOrders
        });

    } catch (error) {
        console.error('Error creating manual orders:', error);
        res.status(500).json({
            success: false,
            message: 'Error creating orders',
            error: error instanceof Error ? error.message : 'Unknown error',
            data: []
        });
    }
};