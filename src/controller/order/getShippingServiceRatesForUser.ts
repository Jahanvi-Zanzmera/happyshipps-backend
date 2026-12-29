import { Request, Response } from 'express';
import { JwtPayload } from 'jsonwebtoken';
import ShippingRate from '../../models/shippingRateModel';
import Address from '../../models/addressModel';
import Rate from '../../models/ratesModel';
import Order from '../../models/orderModel';
import { Product } from '../../models/productModel';
import mongoose from 'mongoose';

interface CommonRate {
    mode: string;
    id: string;
    provider: string;
    service: string;
    rate: number;
    currency: string;
    retailRate: number;
    retailCurrency: string;
    listRate: number;
    listCurrency: string;
    estimatedDays: string | null;
    deliveryDate: string | null;
    shipmentId: string;
    carrierAccountId: string;
    signatureRate?: number;
    imageUrl?: string | null;
}

export const getShippingServiceRatesForUser = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const orderId = req.params.orderId;
    const { toAddress: toAddressId } = req.body;
    const userId = (req.user as JwtPayload).userId;

    try {
        // Fetch order details to get the category
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        // Fetch product category details
        const product = await Product.findOne({ category: order.shipments.category });
        if (!product) {
            return res.status(404).json({
                success: false,
                message: 'Product category not found',
                data: []
            });
        }

        // Fetch delivery address
        const toAddress = await Address.findOne({ serviceId: toAddressId });
        if (!toAddress) {
            return res.status(404).json({
                success: false,
                message: 'Delivery address not found',
                data: []
            });
        }

        // Get destination country from toAddress
        const destinationCountry = (toAddress.serviceData as { country: string })?.country;
        if (!destinationCountry) {
            return res.status(400).json({
                success: false,
                message: 'Destination country not found in address',
                data: []
            });
        }

        // Find all rates that include both the destination country and product category
        const availableRates = await Rate.find({
            'rateDetails': {
                $elemMatch: {
                    'country': destinationCountry,
                    'status': true,
                    'category': product._id
                }
            }
        });

        // Format rates for response
        const formattedRates: CommonRate[] = availableRates.flatMap(rate => {
            const matchingRateDetails = rate.rateDetails.filter(detail =>
                detail.country.includes(destinationCountry) &&
                detail.status &&
                detail.category.some((cat: any) => cat.equals(product._id))
                // detail.category.some((cat: mongoose.Types.ObjectId) => cat.equals(new mongoose.Types.ObjectId(product._id)))
            );

            return matchingRateDetails.map(detail => ({
                mode: 'test', // or 'production' based on your environment
                id: new mongoose.Types.ObjectId().toString(),
                provider: rate.carrier,
                service: rate.service,
                rate: detail.rate,
                currency: detail.currency,
                retailRate: detail.rate,
                retailCurrency: detail.currency,
                listRate: detail.rate,
                listCurrency: detail.currency,
                estimatedDays: detail.estimatedDays,
                deliveryDate: null,
                shipmentId: (rate as any)._id.toString(),
                carrierAccountId: (rate as any)._id.toString(),
                signatureRate: detail.signatureRate,
                imageUrl: rate.imageUrl || null,
            }));
        });

        if (formattedRates.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No shipping rates available for this destination and product category',
                data: []
            });
        }

        // Store rates for the order
        const shippingRateDoc = await ShippingRate.create({
            orderId: orderId,
            rates: {
                available: formattedRates
            }
        });

        res.status(200).json({
            success: true,
            message: 'Shipping rates retrieved successfully',
            data: {
                shippingRateId: shippingRateDoc._id,
                rates: formattedRates
            }
        });
    } catch (error) {
        console.error('Error fetching shipping rates:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching shipping rates',
            error: (error as Error).message,
            data: []
        });
    }
};