import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { JwtPayload } from 'jsonwebtoken';
import Order from '../../models/orderModel';
import Address from '../../models/addressModel';
import { EASYPOST_BASE_URL } from '../../service/shippingServices/index';
import axios from 'axios';

interface OrderData {
    fromAddressId: string;
    toAddress: any;
    packageDimension: {
        length: number;
        width: number;
        height: number;
        weight: number;
    };
    shipments: any;
    note: string;
    userId?: string;
}

function generateOrderId(): string {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_${randomDigits}`;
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

function convertGramsToKg(weightInGrams: number): number {
    return weightInGrams / 1000;
}

function calculateDimensionalWeightInGrams(length: number, width: number, height: number): number {
    const dimensionalFactor = 5000;
    // Convert dimensional weight to grams (multiply by 1000)
    return ((length * width * height) / dimensionalFactor) * 1000;
}

function calculateBillableWeightInGrams(weightInGrams: number, length: number, width: number, height: number): number {
    const dimensionalWeightGrams = calculateDimensionalWeightInGrams(length, width, height);
    return Math.max(weightInGrams, dimensionalWeightGrams);
}

export const createUserOrderController = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const orderData: OrderData = req.body;
    // Get userId from request body if provided, otherwise use the authenticated user's ID
    const userId = orderData.userId || (req.user as JwtPayload).userId;

    let session: mongoose.ClientSession | null = null;

    try {
        session = await mongoose.startSession();
        await session.withTransaction(async () => {
            // Create EasyPost address for 'to' address
            const easyPostAddress = await createEasyPostAddress(orderData.toAddress);

            // Prepare address document
            const toAddress = {
                userId,
                addressType: 'DELIVERY',
                serviceName: 'EASYPOST',
                serviceId: easyPostAddress.id,
                serviceData: easyPostAddress,
            };

            // Generate orderId
            const orderId = generateOrderId();

            // Calculate billable weight in grams
            const billableWeightGrams = calculateBillableWeightInGrams(
                orderData.packageDimension.weight,
                orderData.packageDimension.length,
                orderData.packageDimension.width,
                orderData.packageDimension.height
            );

            // Save address and order
            const [savedToAddress] = await Address.create([toAddress], { session });
            const [savedOrder] = await Order.create([{
                _id: orderId,
                userId,
                toAddress: savedToAddress.serviceId,
                fromAddress: orderData.fromAddressId,
                shipments: orderData.shipments,
                packageDimension: {
                    ...orderData.packageDimension,
                    weight: orderData.packageDimension.weight,
                },
                shipmentStatus: 'PENDING',
                pickupStatus: 'PENDING',
                note: orderData.note,
                billableWeight: billableWeightGrams, // Store billable weight in grams
            }], { session });

            // Create a new object with renamed _id field
            const orderResponse = {
                ...savedOrder.toObject(),
                orderId: savedOrder._id,
            };
            // Remove the _id field
            delete orderResponse._id;

            res.status(201).json({
                success: true,
                message: 'Order created successfully',
                data: orderResponse,
            });
        });
    } catch (error) {
        console.error('Error creating order:', error);
        res.status(500).json({
            success: false,
            message: 'Error creating the order',
            error: error,
            data: []
        });
    } finally {
        if (session) {
            await session.endSession();
        }
    }
};
