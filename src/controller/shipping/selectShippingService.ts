import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import mongoose from 'mongoose';
import ShippingRate from '../../models/shippingRateModel';
import Order from '../../models/orderModel';
import { getOrdersWithAddresses } from '../label/getOrderWithAddress';
import { generateShipmentLabel } from '../label/labelGenerator';
import { uploadToS3 } from '../../service/aws/s3Service';
import { JwtPayload } from 'jsonwebtoken';

async function deleteOtherRates(orderId: string) {
    try {
        const result = await ShippingRate.deleteMany({
            orderId: orderId,
            'selectedRate.rateId': { $exists: false }
        });
        console.log(`Deleted ${result.deletedCount} other rates for order ${orderId}`);
    } catch (error) {
        console.error('Error deleting other rates:', error);
    }
}

export const selectShippingService = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array(),
            message: 'validation error',
            data: []
        });
    }

    try {
        const { orderId } = req.params;
        const { rateId, service, isSignature } = req.body;
        const userId = (req.user as JwtPayload).userId;

        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        // Fetch all ShippingRate documents for the given orderId
        const shippingRates = await ShippingRate.find({ orderId: orderId });

        if (shippingRates.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Shipping rates not found',
                data: []
            });
        }

        // Find the shipping rate that contains the provided service and rateId
        let selectedShippingRate;
        let selectedRateDetails;
        let rateProvider;

        for (const rate of shippingRates) {
            // Changed to check available rates array
            const availableRates = rate.rates.available || [];
            const foundRate = availableRates.find(r => r.id === rateId);
            if (foundRate) {
                selectedShippingRate = rate;
                selectedRateDetails = foundRate;
                rateProvider = foundRate.provider;
                break;
            }
        }

        if (!selectedShippingRate || !selectedRateDetails) {
            return res.status(404).json({
                success: false,
                message: 'Shipping rate not found for the provided rateId',
                data: []
            });
        }

        // Update the selectedRate in the ShippingRate document with the actual service name
        selectedShippingRate.selectedRate = {
            service: selectedRateDetails.service, // Use the service name from rate details
            rateId
        };
        await selectedShippingRate.save();

        // Update the Order model
        order.shipmentStatus = 'READY_TO_PICKUP';
        order.pickupStatus = 'PICKUP_SCHEDULE';
        order.serviceName = service.toUpperCase();
        order.shipmentId = selectedRateDetails.shipmentId;
        order.price = Number(selectedRateDetails.rate);
        order.isSignature = Boolean(isSignature);
        order.signatureCharge = isSignature ? Number(selectedRateDetails.signatureRate) : 0;
        await order.save();

        // Generate shipping label
        let orderObject: any;
        try {
            // Get order with formatted addresses using existing function
            const [orderWithAddresses] = await getOrdersWithAddresses([orderId], userId);

            // Generate the label
            const labelBuffer = await generateShipmentLabel(orderWithAddresses);

            // Generate unique key for S3
            const key = `shipment-labels/${Date.now()}-${orderId}.png`;

            // Upload to S3 and get URL
            const labelUrl = await uploadToS3(labelBuffer, key);

            // Update order with label URL
            order.labelUrl = labelUrl;
            await order.save();

            // Convert the order to a plain object and rename _id to id
            orderObject = order.toObject();
            orderObject.id = orderObject._id;
            delete orderObject._id;
            orderObject.labelUrl = labelUrl;
        } catch (labelError) {
            console.error('Error generating label:', labelError);
            orderObject = order.toObject();
            orderObject.id = orderObject._id;
            delete orderObject._id;
            orderObject.labelGenerationFailed = true;
        }

        // Asynchronously delete other rates
        deleteOtherRates(orderId);

        return res.status(200).json({
            success: true,
            message: 'Shipping service selected and label generated successfully',
            data: {
                order: orderObject,
                selectedRate: {
                    service: selectedRateDetails.service,
                    rateId,
                    details: selectedRateDetails
                }
            }
        });
    } catch (error) {
        console.error('Error in selectShippingService:', error);
        return res.status(500).json({
            success: false,
            message: 'An error occurred while processing the request',
            data: []
        });
    }
}
