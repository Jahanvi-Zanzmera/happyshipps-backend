import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Order from '../../models/orderModel';
import ShippingRate from '../../models/shippingRateModel'; 
import { JwtPayload } from 'jsonwebtoken';

export const fetchShippingRatesController = async (req: Request, res: Response) => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array(),
            data: []
        });
    }

    const userId = (req.user as JwtPayload).userId;
    const { orderId } = req.params;

    try {
        // Find the order with matching order ID and user ID
        const order = await Order.findOne({
            _id: orderId,
            userId: userId,
            isDeleted: false,
        });

        // If order is not found, send an error response
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found', data: [] });
        }
        // Fetch shipping rates for the order
        const rates = await ShippingRate.find({ orderId: orderId }).lean();

        // If rates are not available, send a response indicating no rates found
        if (!rates.length) {
            return res.status(404).json({ success: false, message: 'No rates found for this order', data: [] });
        }

        // Rename _id to id in each rate object
        const ratesWithIdRenamed = rates.map(rate => {
            const { _id, ...rateData } = rate;
            return { id: _id, ...rateData };
        });

        // Send a success response with the filtered rates data
        res.status(200).json({
            success: true,
            message: 'Shipping rates fetched successfully',
            data: ratesWithIdRenamed,
        });
    } catch (error) {

        console.error('Error fetching shipping rates:', error);
        // Handle server errors
        res.status(500).json({
            success: false,
            message: 'Error fetching shipping rates',
            data: [],
        });
    }
};
