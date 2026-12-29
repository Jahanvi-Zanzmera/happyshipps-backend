import { Request, Response } from 'express';
import { EASYPOST_BASE_URL, SHIPPO_BASE_URL } from '../../service/shippingServices/index';
import axios from 'axios';
import ShippingRate from '../../models/shippingRateModel';
import Address from '../../models/addressModel';
import AdminOrder from '../../models/adminOrderModel';
import Order from '../../models/orderModel';
import User from '../../models/userModel';


interface OrderData {
    toAddress: string;
    fromAddress: string;
    parcel: {
        length: string;
        width: string;
        height: string;
        weight: string;
    };
}

interface CommonRate {
    mode: string;
    id: string;
    provider: string;
    service: string;
    rate: string;
    currency: string;
    retailRate: string;
    retailCurrency: string;
    listRate: string;
    listCurrency: string;
    estimatedDays: number | null;
    deliveryDate: string | null;
    shipmentId: string;
    carrierAccountId: string;
}

function mapEasyPostRate(rate: any): CommonRate {
    return {
        id: rate.id,
        provider: rate.carrier,
        mode: 'test',
        service: rate.service,
        rate: rate.rate,
        currency: rate.currency,
        retailRate: rate.retail_rate,
        retailCurrency: rate.retail_currency,
        listRate: rate.list_rate,
        listCurrency: rate.list_currency,
        estimatedDays: rate.est_delivery_days,
        deliveryDate: rate.delivery_date,
        shipmentId: rate.shipment_id,
        carrierAccountId: rate.carrier_account_id
    };
}

function mapShippoRate(rate: any): CommonRate {
    return {
        mode: 'test',
        id: rate.object_id,
        provider: rate.provider,
        service: rate.servicelevel.name,
        rate: rate.amount,
        currency: rate.currency,
        retailRate: rate.amount_local, // Assuming amount_local is equivalent to retail_rate
        retailCurrency: rate.currency_local, // Assuming currency_local is equivalent to retail_currency
        listRate: rate.amount, // Shippo response does not have a list_rate field, using amount as a placeholder
        listCurrency: rate.currency, // Shippo response does not have a list_currency field, using currency as a placeholder
        estimatedDays: rate.estimated_days,
        deliveryDate: null, // Shippo response does not have a delivery_date field
        shipmentId: rate.shipment,
        carrierAccountId: rate.carrier_account
    };
}

function convertGramsToKg(weightInGrams: number): number {
    return weightInGrams / 1000;
}

async function createEasyPostShipment(orderData: OrderData, isSignatureRequired: boolean) {
    const shipmentData = {
        shipment: {
            to_address: { id: orderData.toAddress },
            from_address: { id: orderData.fromAddress },
            parcel: {
                length: orderData.parcel.length,
                width: orderData.parcel.width,
                height: orderData.parcel.height,
                weight: 4,
                // weight: convertGramsToKg(Number(orderData.parcel.weight))
            },
            options: {
                "label_format": "PDF"
            },
            ...(isSignatureRequired && {
                options: {
                    delivery_confirmation: "SIGNATURE"
                }
            })
        }
    };

    // console.log('shipmentData ==', shipmentData)
    const response = await axios.post(`${EASYPOST_BASE_URL}/shipments`, shipmentData, {
        headers: {
            'Authorization': `Bearer ${process.env.EASYPOST_PROD_API_KEY}`,
            'Content-Type': 'application/json'
        }
    });

    return response.data;
}

async function createShippoShipment(toAddress: any, fromAddress: any, parcel: any, isSignatureRequired: boolean) {
    const shipmentData = {
        address_to: {
            name: toAddress.serviceData.name,
            street1: toAddress.serviceData.street1,
            street2: toAddress.serviceData.street2,
            city: toAddress.serviceData.city,
            state: toAddress.serviceData.state,
            zip: toAddress.serviceData.zip,
            country: toAddress.serviceData.country,
            phone: toAddress.serviceData.phone,
            email: toAddress.serviceData.email
        },
        address_from: {
            name: fromAddress.serviceData.name,
            street1: fromAddress.serviceData.street1,
            street2: fromAddress.serviceData.street2,
            city: fromAddress.serviceData.city,
            state: fromAddress.serviceData.state,
            zip: fromAddress.serviceData.zip,
            country: fromAddress.serviceData.country,
            phone: fromAddress.serviceData.phone,
            email: fromAddress.serviceData.email
        },
        parcels: [{
            length: 10,
            width: 8,
            height: 1,
            weight: 4,
            mass_unit: 'oz',
            distance_unit: 'in'
        }],
        ...(isSignatureRequired && {
            extra: {
                signature_confirmation: true
            }
        })
    };

    const response = await axios.post(`${SHIPPO_BASE_URL}/shipments`, shipmentData, {
        headers: {
            'Authorization': `ShippoToken ${process.env.SHIPPO_PROD_API_KEY}`,
            'Content-Type': 'application/json'
        }
    });
    return response.data;
}

export const getShippingServiceRatesForAdmin = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const orderId = req.params.orderId;
    const orderData: OrderData = req.body;

    try {
        // Find the order first
        const order = await Order.findById(orderId);
        if (!order) {
            return res.status(404).json({ success: false, message: 'Order not found' });
        }

        // Find admin's primary pickup address
        const admin = await User.findOne({ role: 'ADMIN' });
        if (!admin) {
            return res.status(404).json({ success: false, message: 'Admin not found' });
        }

        const adminPickupAddress = await Address.findOne({
            userId: admin._id,
            addressType: 'PICKUP',
            isPrimary: true
        });

        if (!adminPickupAddress) {
            return res.status(400).json({
                success: false,
                message: 'Admin pickup address not found',
                data: []
            });
        }

        if (!adminPickupAddress?.serviceId) {
            return res.status(400).json({
                success: false,
                message: 'Admin pickup address serviceId not found',
                data: []
            });
        }

        // Override the fromAddress with admin's pickup address
        orderData.fromAddress = adminPickupAddress.serviceId;
        // Use order's toAddress directly
        orderData.toAddress = order.toAddress;

        const isSignatureRequired = order.isSignature || false;

        // Add debug logging
        // console.log("Looking up addresses with:", {
        //     toAddressServiceId: orderData.toAddress,
        //     fromAddressServiceId: orderData.fromAddress
        // });

        const results = await Promise.allSettled([
            Address.findOne({ serviceId: orderData.toAddress }),
            Address.findOne({ serviceId: orderData.fromAddress })
        ]);

        // // Add debug logging for results
        // console.log("Address lookup results:", {
        //     toAddress: results[0],
        //     fromAddress: results[1]
        // });

        const toAddress = results[0].status === 'fulfilled' ? results[0].value : null;
        const fromAddress = results[1].status === 'fulfilled' ? results[1].value : null;

        if (!toAddress || !fromAddress) {
            return res.status(400).json({ success: false, message: 'One or more addresses could not be fetched.' });
        }

        let easyPostRates = [];
        let shippoRates = [];
        let easyPostError = null;
        let shippoError = null;

        try {
            const easyPostShipment = await createEasyPostShipment(orderData, isSignatureRequired);
            easyPostRates = easyPostShipment.rates ? easyPostShipment.rates.map(mapEasyPostRate) : [];
        } catch (error: any) {
            console.error('EasyPost Error Details:', {
                message: error.message,
                response: {
                    data: error.response?.data,
                    status: error.response?.status,
                    headers: error.response?.headers
                },
                config: {
                    url: error.config?.url,
                    method: error.config?.method,
                    data: error.config?.data
                }
            });
            easyPostError = error.response?.data?.error?.message || error.message || 'EasyPost API Error';
        }

        try {
            const shippoShipment = await createShippoShipment(toAddress, fromAddress, orderData.parcel, isSignatureRequired);
            shippoRates = shippoShipment.rates ? shippoShipment.rates.map(mapShippoRate) : [];
        } catch (error: any) {
            shippoError = error.message || 'Shippo API Error';
        }

        if (easyPostRates.length === 0 && shippoRates.length === 0) {
            await AdminOrder.findOneAndUpdate(
                { orderId: orderId },
                { $set: { orderType: 'MANUAL' } },
                { new: true, upsert: true }
            );

            return res.status(404).json({
                success: false,
                message: 'No shipping rates available for this order',
                errors: { easyPostError, shippoError },
                data: []
            });
        }

        const shippingRateDoc = await ShippingRate.create({
            orderId: orderId,
            rates: {
                easypost: easyPostRates,
                shippo: shippoRates,
            },
        });

        res.status(200).json({
            success: true,
            message: 'Shipping rates fetched successfully',
            data: {
                shippingRateId: shippingRateDoc._id,
                rates: shippingRateDoc.rates
            },
            errors: { easyPostError, shippoError }
        });
    } catch (error: any) {
        console.error('Error creating shipment and storing rates:', error);

        res.status(500).json({
            success: false,
            message: 'Unable to fetch shipment rates',
            error: error.message || 'Unknown error occurred',
            data: []
        });
    }
};