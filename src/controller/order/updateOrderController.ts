import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Order from '../../models/orderModel';
import Address from '../../models/addressModel';
import { validationResult } from 'express-validator';
import { JwtPayload } from 'jsonwebtoken';
import { EASYPOST_BASE_URL } from '../../service/shippingServices/index';
import axios from 'axios';

function calculateDimensionalWeightInGrams(length: number, width: number, height: number): number {
    const dimensionalFactor = 5000;
    return ((length * width * height) / dimensionalFactor) * 1000;
}

function calculateBillableWeightInGrams(weightInGrams: number, length: number, width: number, height: number): number {
    const dimensionalWeightGrams = calculateDimensionalWeightInGrams(length, width, height);
    return Math.max(weightInGrams, dimensionalWeightGrams);
}

async function createEasyPostAddress(addressData: any) {
    const response = await axios.post(`${EASYPOST_BASE_URL}/addresses`, addressData, {
        headers: {
            'Authorization': `Bearer ${process.env.EASYPOST_PROD_API_KEY}`,
            'Content-Type': 'application/json'
        }
    });
    return response.data;
}

export const updateOrderController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array()
        });
    }

    const { orderId } = req.params;
    const { toAddress, fromAddress, shipments, packageDimension, note } = req.body;

    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const userId = req.body.userId || (req.user as JwtPayload).userId;
    // const userId = (req.user as JwtPayload).userId;

    let session: mongoose.ClientSession | null = null;

    try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            // Find the order by ID and ensure it belongs to the current user
            const order = await Order.findById(orderId);

            if (!order) {
                return res.status(404).json({
                    success: false,
                    message: 'Order not found',
                    data: []
                });
            }

            if (!order.userId.equals(userId)) {
                return res.status(403).json({
                    success: false,
                    message: 'Not authorized to update this order',
                    data: []
                });
            }

            if (order.shipmentStatus !== 'PENDING') {
                return res.status(400).json({
                    success: false,
                    message: 'Order can only be updated when status is PENDING',
                    data: []
                });
            }


            let updatedToAddress: any = order.toAddress;

            // If new toAddress is provided, create a new EasyPost address
            if (toAddress && typeof toAddress === 'object') {
                const easyPostAddress = await createEasyPostAddress(toAddress);
                const newToAddress = {
                    userId,
                    addressType: 'DELIVERY',
                    serviceName: 'EASYPOST',
                    serviceId: easyPostAddress.id,
                    serviceData: easyPostAddress,
                };
                const [savedToAddress] = await Address.create([newToAddress], { session });
                updatedToAddress = savedToAddress.serviceId;
            }

            // Calculate new billable weight if package dimensions are provided
            let billableWeightGrams = order.billableWeight;
            if (packageDimension) {
                const weight = packageDimension.weight || order.packageDimension.weight;
                const length = packageDimension.length || order.packageDimension.length;
                const width = packageDimension.width || order.packageDimension.width;
                const height = packageDimension.height || order.packageDimension.height;

                billableWeightGrams = calculateBillableWeightInGrams(weight, length, width, height);
            }

            // Update the order with new billable weight
            const updatedOrder = await Order.findByIdAndUpdate(
                orderId,
                {
                    $set: {
                        toAddress: updatedToAddress,
                        fromAddress: fromAddress || order.fromAddress,
                        shipments: shipments || order.shipments,
                        packageDimension: packageDimension || order.packageDimension,
                        note: note || order.note,
                        billableWeight: billableWeightGrams
                    }
                },
                { new: true, session }
            );

            if (!updatedOrder) {
                throw new Error('Failed to update order');
            }

            // Create response object
            const orderResponse = {
                ...updatedOrder.toObject(),
                orderId: updatedOrder._id,
            };
            delete orderResponse._id;

            res.status(200).json({
                success: true,
                message: 'Order updated successfully',
                data: orderResponse
            });
        });
    } catch (error) {
        console.error('Error updating order:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating order',
            data: []
        });
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};
