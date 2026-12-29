import axios from 'axios';
import https from 'https';
import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Address from '../../models/addressModel';
import { JwtPayload } from 'jsonwebtoken';
import { EASYPOST_BASE_URL } from "../../service/shippingServices/index";

export const createAddressController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    const { address, addressType } = req.body;
    const { name, company, street1, street2, city, state, zip, country, email, phone } = address;

    // Check if user is authenticated
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized'
        });
    }

    try {
        const userId = (req.user as JwtPayload).userId;

        // Check for existing non-deleted PICKUP addresses
        const existingPickupAddresses = await Address.find({
            userId,
            addressType: 'PICKUP',
            isDeleted: { $ne: true } // Only consider non-deleted addresses
        });

        // Set isPrimary true if this is the first active PICKUP address
        const isPrimaryAddress = addressType === 'PICKUP' && existingPickupAddresses.length === 0;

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
            // verify: true
        };

        // Create axios instance with keepAlive
        const easyPostAxios = axios.create({
            baseURL: EASYPOST_BASE_URL,
            timeout: 30000, // 60 seconds
            httpsAgent: new https.Agent({ keepAlive: true, keepAliveMsecs: 15000 }),
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.EASYPOST_PROD_API_KEY}`
            }
        });

        // Call EasyPost API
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

        const newDeliveryAddress = new Address({
            userId: userId,
            addressType: addressType,
            serviceName: 'EASYPOST',
            serviceId: easyPostAddress.id,
            serviceData: easyPostAddress,
            isPrimary: isPrimaryAddress,
            isDeleted: false // Explicitly set as not deleted
        });

        const savedAddress = await newDeliveryAddress.save();

        // Convert to plain object and rename _id to id
        const { _id, ...addressData } = savedAddress.toObject();

        res.status(201).json({
            success: true,
            message: 'Address created successfully',
            data: { id: _id, ...addressData }
        });
    } catch (error: any) {
        console.error('Error creating address:', error);

        res.status(500).json({
            success: false,
            message: 'Error creating address',
            errors: error,
            data: []
        });
    }
};
