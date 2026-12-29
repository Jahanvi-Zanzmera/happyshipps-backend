import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';
import Address from '../../models/addressModel';
import { validationResult } from 'express-validator';
import { JwtPayload } from 'jsonwebtoken';
import { EASYPOST_BASE_URL } from '../../service/shippingServices/index';
import axios from 'axios';
import mongoose from 'mongoose';
import Order from '../../models/orderModel';

// TODO 
// have userId & orderId so we don't need to create and store address we justt


function generateOrderId(): string {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_${randomDigits}`;
}


export const mapManualOrders = async (req: Request, res: Response) => {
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
    const orders = req.body;

    if (!Array.isArray(orders)) {
        return res.status(400).json({
            success: false,
            message: 'Request body must be an array of orders',
            data: []
        });
    }

    let session: mongoose.ClientSession | null = null;
    const responseOrders:any = [];

    try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            // Fetch creator's primary pickup address
            const creatorAddress = await Address.findOne({
                userId: orderCreatorId,
                addressType: 'PICKUP',
                isPrimary: true
            }).session(session);

            if (!creatorAddress) {
                throw new Error('No primary pickup address found for order creator');
            }

            for (const order of orders) {
                const { metadata, orderData, trackingNumber } = order;

                // Fetch the order to get the address IDs
                const existingOrder = await Order.findById(metadata.orderId).session(session);
                if (!existingOrder) {
                    throw new Error(`Order with ID ${metadata.orderId} not found`);
                }

                // Update trackingNumber in Order model
                if (trackingNumber) {
                    const updatedOrder = await Order.findByIdAndUpdate(
                        metadata.orderId,
                        { trackingNumber },
                        { session, new: true }
                    );
                }

                const orderId = generateOrderId();

                const adminOrderData: any = {
                    _id: orderId,
                    userId: new mongoose.Types.ObjectId(metadata.userId),
                    orderCreatorId: new mongoose.Types.ObjectId(orderCreatorId),
                    orderId: metadata.orderId,
                    toAddress: existingOrder.toAddress,
                    fromAddress: creatorAddress.serviceId,
                    orderType: 'MANUAL',
                    shipmentStatus: 'ORDER_GENERATED',
                    isDeleted: false,
                    invoiced: false,
                    orderDate: new Date(),
                    metadata: metadata
                };

                if (orderData && orderData.shipments && orderData.shipments.length > 0) {
                    const shipment = orderData.shipments[0];
                    adminOrderData.serviceName = orderData.serviceName;
                    
                    // Add shipment-related fields
                    adminOrderData.postageLabel = shipment.postageLabel || {};
                    adminOrderData.trackingCode = shipment.trackingCode || null;
                    adminOrderData.price = shipment.selectedRate?.rate 
                        ? parseFloat(shipment.selectedRate.rate) 
                        : null;
                    adminOrderData.selectedRate = shipment.selectedRate || null;
                    adminOrderData.tracker = shipment.tracker || {};
                    adminOrderData.orderData = orderData;
                }

                // Create admin order
                const [savedAdminOrder] = await AdminOrder.create([adminOrderData], { session });

                const responseOrder = savedAdminOrder.toObject();
                responseOrder.id = responseOrder._id;
                delete responseOrder._id;

                responseOrders.push(responseOrder);
            }
        });

        res.status(201).json({
            success: true,
            message: 'Manual orders mapped successfully',
            data: responseOrders
        });
    } catch (error) {
        console.error('Error updating orders:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating orders',
            error: error,
            data: []
        });
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};
