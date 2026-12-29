import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { JwtPayload } from 'jsonwebtoken';
import { getOrdersWithAddresses } from './getOrderWithAddress';
import { generateShipmentLabel } from './labelGenerator';
import { uploadToS3 } from '../../service/aws/s3Service';
import Order from '../../models/orderModel';

export const createShipmentLabelController = async (req: Request, res: Response) => {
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
    const userId = (req.user as JwtPayload).userId;
    // const labelURL = 'https://happy-ships-storage.s3.eu-north-1.amazonaws.com/shipment-labels/IMG-20240724-WA0010.jpg';

    if (!Array.isArray(orderIds) || orderIds.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid or empty orderIds array',
            data: []
        });
    }

    try {
        const ordersWithAddresses = await getOrdersWithAddresses(orderIds, userId);

        const generatedLabels = await Promise.all(ordersWithAddresses.map(async (order) => {
            // Check if label URL already exists for this order
            const existingOrder = await Order.findById(order.orderId);
            if (existingOrder?.labelUrl) {
                return { 
                    orderId: order.orderId, 
                    labelUrl: existingOrder.labelUrl 
                };
            }

            // If no label URL exists, generate and upload new label
            const labelBuffer = await generateShipmentLabel(order);
            const key = `shipment-labels/${Date.now()}-${order.orderId}.png`;
            // const key = `shipment-labels/${Date.now()}-${order.orderId}.pdf`;
            const labelUrl = await uploadToS3(labelBuffer, key);

            // Store the label URL in the order document
            await Order.findByIdAndUpdate(order.orderId, { labelUrl });

            return { 
                orderId: order.orderId, 
                labelUrl 
            };
        }));

        return res.status(200).json({
            success: true,
            message: 'Shipment labels processed successfully',
            data: generatedLabels
        });

    } catch (error) {
        console.error('Error in createShipmentLabelController:', error);
        return res.status(500).json({
            success: false,
            message: 'unable to generate shipment label',
            data: [],
            error: error,
        });
    }
};