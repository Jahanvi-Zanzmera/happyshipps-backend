import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';
import Order from '../../models/orderModel';
import { validationResult } from 'express-validator';

export const matchTrackingCodeController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            errors: errors.array(),
            message: 'validation error',
            data: []
        });
    }

    const { trackingCode } = req.params;

    try {
        // Validate trackingCode
        if (!trackingCode || trackingCode.trim() === '') {
            return res.status(400).json({
                success: false,
                message: 'trackingCode is required',
                data: []
            });
        }

        let matchingOrder = null;
        const requestTrackingCode = trackingCode.toString().trim();

        // First try: Direct exact match
        matchingOrder = await AdminOrder.findOne({
            'orderData.shipments.trackingCode': requestTrackingCode,
        });

        if (matchingOrder) {
            console.log('Found exact match');
        }

        // Second try: Substring matching with proper validation
        if (!matchingOrder) {
            // Get all orders with valid tracking codes
            const orders = await AdminOrder.find({
                'orderData.shipments': {
                    $elemMatch: {
                        'trackingCode': {
                            $exists: true,
                            $nin: [null, '', '0', 0],
                            $type: 'string'
                        }
                    }
                }
            });

            console.log(`Found ${orders.length} orders with valid tracking codes`);

            // Check each order's tracking codes
            for (const order of orders) {
                if (!order.orderData || !order.orderData.shipments) continue;

                for (const shipment of order.orderData.shipments) {
                    if (!shipment.trackingCode) continue;

                    const dbTrackingCode = shipment.trackingCode.toString().trim();

                    // Skip invalid tracking codes
                    if (!dbTrackingCode ||
                        dbTrackingCode === '' ||
                        dbTrackingCode === '0' ||
                        dbTrackingCode === 'null' ||
                        dbTrackingCode === 'undefined' ||
                        dbTrackingCode.length < 10) { // Assuming valid tracking codes are at least 10 chars
                        continue;
                    }

                    console.log(`Checking DB tracking code: ${dbTrackingCode}`);

                    // Check if request tracking code contains DB tracking code
                    if (requestTrackingCode.includes(dbTrackingCode)) {
                        matchingOrder = order;
                        console.log(`✅ MATCH FOUND! DB: ${dbTrackingCode}, Request: ${requestTrackingCode}`);
                        break;
                    }
                }

                if (matchingOrder) break;
            }
        }

        // Third try: More strict regex approach
        if (!matchingOrder) {
            console.log('Trying regex approach...');

            const orders = await AdminOrder.find({
                'orderData.shipments': {
                    $elemMatch: {
                        'trackingCode': {
                            $exists: true,
                            $nin: [null, '', '0', 0],
                            $regex: /^[0-9]{10,}$/ // Only numeric tracking codes with at least 10 digits
                        }
                    }
                }
            });

            for (const order of orders) {
                if (!order.orderData || !order.orderData.shipments) continue;

                for (const shipment of order.orderData.shipments) {
                    if (!shipment.trackingCode) continue;

                    const dbTrackingCode = shipment.trackingCode.toString().trim();

                    // Additional validation
                    if (!dbTrackingCode ||
                        dbTrackingCode === '0' ||
                        dbTrackingCode.length < 10 ||
                        !/^\d+$/.test(dbTrackingCode)) {
                        continue;
                    }

                    // Check if dbTrackingCode is a substring of requestTrackingCode
                    if (requestTrackingCode.includes(dbTrackingCode)) {
                        matchingOrder = order;
                        console.log(`✅ REGEX MATCH FOUND! DB: ${dbTrackingCode}, Request: ${requestTrackingCode}`);
                        break;
                    }
                }

                if (matchingOrder) break;
            }
        }

        if (!matchingOrder) {
            console.log('❌ No valid match found');
            return res.status(404).json({
                success: false,
                message: 'No matching orders found',
                data: []
            });
        }

        // Additional validation: Make sure we found a valid tracking code
        let foundValidTrackingCode = false;
        if (matchingOrder.orderData && matchingOrder.orderData.shipments) {
            for (const shipment of matchingOrder.orderData.shipments) {
                if (shipment.trackingCode &&
                    shipment.trackingCode.toString().trim() !== '0' &&
                    shipment.trackingCode.toString().trim() !== '' &&
                    shipment.trackingCode.toString().trim().length >= 10) {
                    foundValidTrackingCode = true;
                    break;
                }
            }
        }

        if (!foundValidTrackingCode) {
            console.log('❌ Found order but no valid tracking code');
            return res.status(404).json({
                success: false,
                message: 'No matching orders with valid tracking codes found',
                data: []
            });
        }

        // Check if order is already in MANIFEST status
        if (matchingOrder.shipmentStatus === 'MANIFEST') {
            return res.status(400).json({
                success: false,
                message: 'Order is already in MANIFEST status',
                data: []
            });
        }

        // Only update if current status is ORDER_GENERATED
        if (matchingOrder.shipmentStatus !== 'ORDER_GENERATED') {
            return res.status(400).json({
                success: false,
                message: `Order cannot be updated to MANIFEST. Current status: ${matchingOrder.shipmentStatus}`,
                data: []
            });
        }

        // Update the shipment status to MANIFEST
        matchingOrder.shipmentStatus = 'MANIFEST';
        const updatedOrder = await matchingOrder.save();

        // Fetch the corresponding order details from Order model
        let orderDetails: any = null;
        if (matchingOrder.orderId) {
            orderDetails = await Order.findById(matchingOrder.orderId).lean();
        }

        // Convert order to plain object
        const orderObject: any = updatedOrder.toObject();
        orderObject.id = orderObject._id;
        delete orderObject._id;

        // Add packageDimension and shipments from Order model if available
        if (orderDetails) {
            orderObject.packageDimension = orderDetails.packageDimension;
            orderObject.shipments = orderDetails.shipments;
        }

        res.status(200).json({
            success: true,
            message: 'Matching order found and updated to MANIFEST',
            data: orderObject
        });
    } catch (error) {
        console.error('Error matching tracking code:', error);
        res.status(500).json({
            success: false,
            message: 'Error matching tracking code',
            data: [],
            error: error
        });
    }
};