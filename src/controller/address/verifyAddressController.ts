import axios from 'axios';
import https from 'https';
import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Address from '../../models/addressModel';
import { JwtPayload } from 'jsonwebtoken';
import { EASYPOST_BASE_URL } from "../../service/shippingServices/index";
import Order from '../../models/orderModel';

export const varifyAddressController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    // Check if address exists in request body
    if (!req.body.address) {
        return res.status(400).json({
            success: false,
            message: 'Address object is required',
            data: []
        });
    }

    const { orderId, serviceId, address } = req.body;

    // Validate orderId if provided
    if (orderId) {
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }
    }

    // Destructure address only after confirming it exists
    const {
        name,
        company,
        street1,
        street2,
        city,
        state,
        zip,
        country,
        email,
        phone
    } = address;

    if (!serviceId) {
        return res.status(400).json({
            success: false,
            message: 'ServiceId is required',
            data: []
        });
    }

    try {
        // First, check if address exists in DB
        const existingAddress = await Address.findOne({ serviceId });

        if (!existingAddress) {
            return res.status(404).json({
                success: false,
                message: 'Address not found with provided serviceId',
                data: []
            });
        }

        // Prepare data for EasyPost API
        const easyPostData = {
            address: {
                name,
                company,
                street1,
                street2,
                city,
                state,
                zip,
                country,
                phone,
                email
            },
            verify: true
        };

        // Create axios instance with keepAlive
        const easyPostAxios = axios.create({
            baseURL: EASYPOST_BASE_URL,
            timeout: 30000,
            httpsAgent: new https.Agent({ keepAlive: true, keepAliveMsecs: 15000 }),
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.EASYPOST_PROD_API_KEY}`
            }
        });

        // Call EasyPost API to verify address
        const response = await easyPostAxios.post('/addresses', easyPostData);
        const easyPostAddress = response.data;

        // Check address verifications
        const verifications = easyPostAddress.verifications;
        let isAddressValid = true;
        const errorMessages: { [key: string]: string[] } = {};

        ['zip4', 'delivery'].forEach(verificationType => {
            if (verifications[verificationType] && !verifications[verificationType].success) {
                isAddressValid = false;
                errorMessages[verificationType] = verifications[verificationType].errors.map((error: { message: string }) => error.message);
            }
        });

        if (!isAddressValid) {
            let errorMessage = 'Address verification failed:';
            if (errorMessages.zip4) {
                errorMessage += ' ZIP code issues: ' + errorMessages.zip4.join(', ') + '.';
            }
            if (errorMessages.delivery) {
                errorMessage += ' Delivery issues: ' + errorMessages.delivery.join(', ') + '.';
            }

            return res.status(400).json({
                success: false,
                message: errorMessage.trim(),
                data: [],
                errors: errorMessages,
            });
        }

        // If verification passes, update both address and order
        const results = await Promise.all([
            // Update existing address
            Address.findOneAndUpdate(
                { serviceId },
                {
                    $set: {
                        serviceData: easyPostAddress,
                        serviceId: easyPostAddress.id
                    }
                },
                { new: true }
            ),
            // Update order if orderId was provided
            orderId ? Order.findByIdAndUpdate(
                orderId,
                { $set: { toAddress: easyPostAddress.id } },
                { new: true }
            ) : Promise.resolve(null)
        ]);

        const [updatedAddress, updatedOrder] = results;

        // Convert address to plain object and rename _id to id
        const { _id, ...addressData } = updatedAddress!.toObject();

        res.status(200).json({
            success: true,
            message: 'Address verified and updated successfully',
            data: {
                id: _id,
                ...addressData,
                orderUpdated: orderId ? true : false,
                newOrderToAddress: updatedOrder?.toAddress
            }
        });

    } catch (error: any) {
        console.error('Error verifying address:', error);
        res.status(500).json({
            success: false,
            message: 'Error verifying address',
            errors: error,
            data: []
        });
    }
};
