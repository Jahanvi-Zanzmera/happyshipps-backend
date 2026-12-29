import { Request, Response } from 'express';
import axios from 'axios';
import Address from '../../models/addressModel';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';
import { EASYPOST_BASE_URL } from "../../service/shippingServices/index";

export const updateAddressController = async (req: Request, res: Response) => {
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

    const userId = (req.user as JwtPayload).userId;
    const { addressId } = req.params;
    const { address } = req.body;

    if (!addressId || !address || typeof address !== 'object' || Object.keys(address).length === 0) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            data: []
        });
    }

    try {
        const selectedAddress:any = await Address.findOne({ _id: addressId, userId, isDeleted: false });

        if (!selectedAddress) {
            return res.status(404).json({
                success: false,
                message: 'Address not found with this id or it is already deleted',
                data: []
            });
        }

        // Prepare data for EasyPost API
        const easyPostData = {
            address: {
                name: address.name,
                company: address.company,
                street1: address.street1,
                street2: address.street2,
                city: address.city,
                state: address.state,
                zip: address.zip,
                country: address.country,
                phone: address.phone,
                email: address.email
            },
            // verify: true
        };

        // Call EasyPost API to create a new address
        const response = await axios.post(`${EASYPOST_BASE_URL}/addresses`, easyPostData, {
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${process.env.EASYPOST_PROD_API_KEY}`
            }
        });

        const newEasyPostAddress = response.data;

        // Check address verifications
        const verifications = newEasyPostAddress.verifications;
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

        // Update the address in your database
        selectedAddress.serviceData = newEasyPostAddress;
        selectedAddress.serviceId = newEasyPostAddress.id;
        
        // Update other fields
        const addressFields = ['name','company','street1', 'street2', 'city', 'state', 'zip', 'country', 'phone', 'email'];
        addressFields.forEach(field => {
            if (address[field] !== undefined) {
                selectedAddress[field] = address[field];
            }
        });

        const updatedAddress = await selectedAddress.save();

        // Convert to plain object and rename _id to id
        const { _id, ...addressData } = updatedAddress.toObject();

        res.status(200).json({
            success: true,
            message: 'Address updated successfully',
            data: { id: _id, ...addressData }
        });
    } catch (error) {
        console.error('Error updating address:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating address',
            data: [],
        });
    }
};
