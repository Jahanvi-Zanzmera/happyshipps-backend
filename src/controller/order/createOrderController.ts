import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import AdminOrder from '../../models/adminOrderModel';
import Order from '../../models/orderModel';
import Address from '../../models/addressModel';
import ShippingRate from '../../models/shippingRateModel';
import { EASYPOST_BASE_URL, SHIPPO_BASE_URL } from '../../service/shippingServices/index';
import axios, { AxiosInstance } from 'axios';
import PackageDimension from '../../types/packageDimension';
import { JwtPayload } from 'jsonwebtoken';
import User from '../../models/userModel';

interface CommonOrderData {
    orderId: string;
    status: string;
    createdAt: string;
    updatedAt: string;
    shipments: Array<{
        shipmentId: string;
        trackingCode?: string;
        status: string;
        parcel: {};
        postageLabel: {};
        selectedRate: {

        };
        tracker: {};
    }>;
}


function generateOrderId(): string {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_${randomDigits}`;
}

// Create memoized axios instances for EasyPost and Shippo
const easyPostApi: AxiosInstance = axios.create({
    baseURL: EASYPOST_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.EASYPOST_PROD_API_KEY}`,
    },
});


const shippoApi: AxiosInstance = axios.create({
    baseURL: SHIPPO_BASE_URL,
    headers: {
        'Content-Type': 'application/json',
        Authorization: `ShippoToken ${process.env.SHIPPO_PROD_API_KEY}`,
    },
});

function convertGramsToKg(weightInGrams: number): number {
    return weightInGrams / 1000;
}

function formatShipmentTitle(shipments: any): string {
    if (!shipments) return '';

    const category = shipments.category || '';

    // If no items or empty items array, just return category
    if (!shipments.items || (Array.isArray(shipments.items) && shipments.items.length === 0)) {
        return category;
    }

    // If items is an array with elements
    if (Array.isArray(shipments.items) && shipments.items.length > 0) {
        return shipments.items
            .map((item: any) => `${category}/${item}`)
            .join(', ');
    }

    // If single item
    return `${category}/${shipments.items}`;
}


const createEasyPostOrder = async (to: string, from: string, shipment: PackageDimension, isSignatureRequired: boolean, userName: string, shipments: any) => {
    const easyPostRequest = {
        order: {
            to_address: to,
            from_address: {
                // "id": "adr_cbd95662b61211efa0a7ac1f6bc539ae"
                "name": "HappyShipps",
                "company": "HappyShipps",
                "street1": "218 W 37th St # 6",
                "street2": "",
                "city": "New York",
                "state": "NY",
                "zip": "10018-6607",
                "country": "US",
                "phone": "551-758-8178"
            },
            shipments: [
                {
                    parcel: {
                        height: 1,
                        width: 8,
                        length: 10,
                        weight: 4,
                    },
                    options: {
                        "print_custom_1": `${userName} - ${formatShipmentTitle(shipments)}`,
                        ...(isSignatureRequired && {
                            delivery_confirmation: "SIGNATURE"
                        })
                    }
                },
            ],
            return_address: {
                "name": "HappyShipps",
                "company": "HappyShipps",
                "street1": "1016 Lenox Pl",
                "street2": "",
                "city": "Goodlettsville",
                "state": "Tennessee",
                "zip": "37072-1898",
                "country": "US",
                "phone": "551-758-8178"
                // "id": "adr_49f7aebab61311efbbc4ac1f6bc539ae"
            },
        },
    };

    try {
        const { data } = await easyPostApi.post('/orders', easyPostRequest);
        // console.log('easypost data ==',data)
        return data;
    } catch (error) {
        console.error('EasyPost API error:', error);
        throw error;
    }
};

const createShippoOrder = async (to: any, from: any, shipment: PackageDimension, shipments: any, isSignatureRequired: boolean, userName: string) => {
    // Add this validation before calling createShippoOrder
    if (!shipments || (!shipments.items && !shipments.category)) {
        throw new Error('Invalid shipment data: items and category are required');
    }

    if (!to.serviceData || !to.serviceData.name || !to.serviceData.street1 || !to.serviceData.city || !to.serviceData.state || !to.serviceData.zip) {
        throw new Error('Invalid address data: missing required fields');
    }

    const shipmentTitle = formatShipmentTitle(shipments);

    const shippoRequest = {
        from_address: {
            "name": "HappyShipps",
            "company": "HappyShipps",
            "street1": "218 W 37th St # 6",
            "street2": "",
            "city": "New York",
            "state": "NY",
            "zip": "10018-6607",
            "country": "US",
            "phone": "551-758-8178"
        },
        to_address: {
            name: to.serviceData.name,
            street1: to.serviceData.street1,
            street2: to.serviceData.street2 || "",
            city: to.serviceData.city,
            state: to.serviceData.state,
            zip: to.serviceData.zip,
            country: to.serviceData.country,
            phone: to.serviceData.phone,
            email: to.serviceData.email
        },
        address_return: {
            "name": "HappyShipps",
            "company": "HappyShipps",
            "street1": "1016 Lenox Pl",
            "street2": "",
            "city": "Goodlettsville",
            "state": "Tennessee",
            "zip": "37072-1898",
            "country": "US",
            "phone": "551-758-8178"
        },
        parcels: [{
            length: "10",
            width: "8",
            height: "1",
            distance_unit: "in",
            weight: "4",
            mass_unit: "oz",
            // template: "81d72bf24f83424097f1d1fbc00d56a7"

        }],
        line_items: [
            {
                title: shipmentTitle,
                quantity: shipments.quantity || 1,
                total_price: "20.00",
                currency: "USD",
                length: "10",
                width: "8",
                height: "1",
                distance_unit: "in",
                weight: "4",
                mass_unit: "oz",
                weight_unit: "oz",
                // template: "81d72bf24f83424097f1d1fbc00d56a7",
                sku: shipments.category || "General",
                metadata: `${userName} - ${shipmentTitle}`
            }
        ],
        ...(isSignatureRequired && {
            extra: {
                signature_confirmation: true
            }
        }),
        placed_at: new Date().toISOString(),
        shipping_cost_currency: "USD",
        shipping_method: "USPS First Class Package",
        total_price: "20.00",
        currency: "USD",
        weight: "4",
        weight_unit: "oz",
        metadata: `${userName} - ${shipmentTitle}`,
        // shipping_method_token: "usps_first",
    };

    try {
        const { data } = await shippoApi.post('/orders', shippoRequest);
        // console.log("Shippo order created:", data); 
        return data;
    } catch (error) {
        console.error('Shippo API error:', error);
        if (axios.isAxiosError(error) && error.response) {
            console.error('Shippo API error details:', error.response.data);
            throw new Error(`Shippo API error: ${JSON.stringify(error.response.data)}`);
        }
        throw error;
    }
};

const mapEasyPostResponse = (data: any): CommonOrderData => {
    const shipment = data.shipments[0] || {};
    const rate = shipment.selected_rate || {};

    const postageLabelFormat = {
        id: shipment.postage_label?.id,
        labelUrl: shipment.postage_label?.label_url
        // labelUrl: shipment.postage_label?.label_pdf_url
    }

    return {
        orderId: data.id,
        status: shipment.status || 'unknown',
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        shipments: [
            {
                shipmentId: shipment.id,
                trackingCode: shipment.tracking_code,
                status: shipment.status,
                parcel: shipment.parcel,
                postageLabel: postageLabelFormat,
                selectedRate: rate,
                tracker: {
                    id: shipment.tracker?.id,
                    trackingCode: shipment.tracker?.tracking_code,
                    status: shipment.tracker?.status,
                    statusDetail: shipment.tracker?.status_detail,
                    estimatedDeliveryDate: shipment.tracker?.est_delivery_date,
                    publicUrl: shipment.tracker?.public_url,
                },
            },
        ],
    };
};

const mapShippoResponse = (createOrderData: any, buyOrderData: any): CommonOrderData => {
    const lineItem = createOrderData.line_items ? createOrderData.line_items[0] : {};
    const shipmentTitle = lineItem && lineItem.title ? lineItem.title : 'General Shipment';

    const rate = buyOrderData.rate ? {
        id: buyOrderData.rate.object_id,
        object: 'Rate',
        createdAt: buyOrderData.object_created,
        updatedAt: buyOrderData.object_updated,
        mode: 'test', // Shippo doesn't have this, defaulting to test
        service: buyOrderData.rate.servicelevel_name,
        carrier: buyOrderData.rate.provider,
        rate: buyOrderData.rate.amount,
        currency: buyOrderData.rate.currency,
        retailRate: buyOrderData.rate.amount_local,
        retailCurrency: buyOrderData.rate.currency_local,
        listRate: buyOrderData.rate.amount,
        listCurrency: buyOrderData.rate.currency,
        billingType: 'shippo',
        deliveryDays: null, // Shippo doesn't provide this
        deliveryDate: null,
        deliveryDateGuaranteed: false,
        estDeliveryDays: null,
        shipmentId: buyOrderData.object_id,
        carrierAccountId: buyOrderData.rate.carrier_account
    } : {
        id: '',
        object: '',
        createdAt: '',
        updatedAt: '',
        mode: '',
        service: null,
        carrier: null,
        rate: null,
        currency: null,
        retailRate: null,
        retailCurrency: null,
        listRate: null,
        listCurrency: null,
        billingType: '',
        deliveryDays: null,
        deliveryDate: null,
        deliveryDateGuaranteed: false,
        estDeliveryDays: null,
        shipmentId: '',
        carrierAccountId: ''
    };

    // Get the best available parcel information
    interface ParcelInfo {
        id?: string;
        length?: number;
        width?: number;
        height?: number;
        weight?: number;
        description?: string;
    }

    let parcelInfo: ParcelInfo = {};
    if (buyOrderData.parcel) {
        parcelInfo = { id: buyOrderData.parcel };
    }

    if (createOrderData.parcels && createOrderData.parcels.length > 0) {
        const parcel = createOrderData.parcels[0];
        parcelInfo = {
            ...parcelInfo,
            length: parcel.length,
            width: parcel.width,
            height: parcel.height,
            weight: parcel.weight || createOrderData.weight || 4,
            description: shipmentTitle
        };
    }

    const postageLabel = buyOrderData.label_url ? { id: buyOrderData.object_id, labelUrl: buyOrderData.label_url } : {};
    const tracker = buyOrderData.tracking_url_provider ? { trackingCode: buyOrderData.tracking_number, publicUrl: buyOrderData.tracking_url_provider } : {};

    return {
        orderId: createOrderData.object_id,
        status: buyOrderData.status || 'unknown',
        createdAt: createOrderData.placed_at,
        updatedAt: buyOrderData.object_updated,
        shipments: [
            {
                shipmentId: lineItem.object_id || buyOrderData.object_id,
                trackingCode: buyOrderData.tracking_number || '',
                status: buyOrderData.tracking_status || 'unknown',
                parcel: {
                    ...parcelInfo,
                    weight: parcelInfo.weight ?? createOrderData.weight ?? 4,
                },
                postageLabel: {
                    id: postageLabel.id,
                    labelUrl: postageLabel.labelUrl,
                },
                selectedRate: {
                    id: rate.id,
                    provider: rate.carrier,
                    service: rate.service,
                    rate: rate.rate,
                    currency: rate.currency,
                    estimatedDays: null,
                },
                tracker: {
                    id: buyOrderData.object_id || '',
                    trackingCode: tracker.trackingCode,
                    status: buyOrderData.tracking_status || '',
                    statusDetail: buyOrderData.tracking_status_details || '',
                    estimatedDeliveryDate: buyOrderData.eta,
                    publicUrl: tracker.publicUrl,
                },
            },
        ],
    };
};

const buyEasyPostOrder = async (easyPostOrderId: string, carrier: string, service: string) => {
    try {
        const { data } = await easyPostApi.post(`/orders/${easyPostOrderId}/buy`, {
            carrier,
            service,
        });
        // console.log('easypost order buy data :', data)
        return data;
    } catch (error) {
        if (axios.isAxiosError(error) && error.response) {
            console.error('EasyPost API error:', error.response.data);
            if (error.response.status === 422) {
                throw new Error('ORDER_ALREADY_PURCHASED');
            }
        } else {
            console.error('EasyPost API error:', error);
        }
        throw error;
    }
};

const buyShippoOrder = async (shippoOrderId: string, fromAddress: any, toAddress: any, parcel: any, userName: string, isSignatureRequired: boolean, shipments: any) => {
    try {
        // Format the shipment title using the existing utility function
        const shipmentTitle = shipments ? formatShipmentTitle(shipments) : '';
        // Truncate shipment title to 30 chars for Shippo reference_2 requirement
        const truncatedShipmentTitle = shipmentTitle.length > 30 ? shipmentTitle.substring(0, 30) : shipmentTitle;
        // console.log('shipmentTitle==', shipmentTitle)

        const requestPayload = {
            shipment: {
                address_from: {
                    "name": "HappyShipps",
                    "company": "HappyShipps",
                    "street1": "218 W 37th St # 6",
                    "street2": "",
                    "city": "New York",
                    "state": "NY",
                    "zip": "10018-6607",
                    "country": "US",
                    "phone": "551-758-8178"
                },
                address_to: {
                    name: toAddress.serviceData.name,
                    street1: toAddress.serviceData.street1,
                    street2: toAddress.serviceData.street2 || "",
                    city: toAddress.serviceData.city,
                    state: toAddress.serviceData.state,
                    zip: toAddress.serviceData.zip,
                    country: toAddress.serviceData.country,
                    phone: toAddress.serviceData.phone,
                    email: toAddress.serviceData.email
                },
                address_return: {
                    "name": "HappyShipps",
                    "company": "HappyShipps",
                    "street1": "1016 Lenox Pl",
                    "street2": "",
                    "city": "Goodlettsville",
                    "state": "Tennessee",
                    "zip": "37072-1898",
                    "country": "US",
                    "phone": "551-758-8178"
                },
                parcels: [
                    {
                        length: "10",
                        width: "8",
                        height: "1",
                        distance_unit: "in",
                        weight: "4",
                        mass_unit: "oz",
                        metadata: `${userName} - ${shipmentTitle}`,
                        // template: "81d72bf24f83424097f1d1fbc00d56a7"
                    }
                ],
                extra: {
                    reference_1: userName,
                    reference_2: truncatedShipmentTitle,
                    ...(isSignatureRequired && {
                        signature_confirmation: true
                    })
                },
                metadata: `${userName} - ${shipmentTitle}`,
            },
            carrier_account: "274cad69c2284c528784c008b33fc1ab",
            servicelevel_token: 'usps_first',
            order: shippoOrderId,
            ...(isSignatureRequired && {
                signature_confirmation: true
            }),
            reference_1: userName,
            reference_2: truncatedShipmentTitle,
            metadata: `${userName} - ${shipmentTitle}`,
        };

        // Make the request
        const { data } = await shippoApi.post(`/transactions/`, requestPayload);
        // console.log('shippo order buy==', data)
        return data;
    } catch (error) {
        console.error('Shippo API error:', error);
        throw error;
    }
};

export const createOrderController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    const { orderId, rateId } = req.body;
    const orderCreatorId = (req.user as JwtPayload).userId;

    try {
        // Fetch the existing order
        const existingOrder = await Order.findById(orderId);
        if (!existingOrder) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        // Fetch the user details
        const user = await User.findById(existingOrder.userId);
        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
                data: []
            });
        }

        const userName = user.userName;

        const isSignatureRequired = existingOrder.isSignature || false;

        // Generate orderId
        const formatedOrderId = generateOrderId();

        // Check pickupStatus
        const isAdvancedOrder = ['PENDING', 'PICKUP_SCHEDULE'].includes(existingOrder.pickupStatus || '');

        // Fetch all shipping rates for the order
        const shippingRates = await ShippingRate.find({ orderId: orderId });
        if (shippingRates.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Shipping rates not found for this order',
                data: []
            });
        }

        // Find the selected rate and service
        let selectedService: string | null = null;
        let selectedRateDetails: any = null;
        let selectedShippingRate: any = null;

        for (const rate of shippingRates) {
            for (const [service, rates] of Object.entries(rate.rates)) {
                const foundRate = rates.find(r => r.id === rateId);
                if (foundRate) {
                    selectedService = service;
                    selectedRateDetails = foundRate;
                    selectedShippingRate = rate;
                    break;
                }
            }
            if (selectedService) break;
        }

        if (!selectedService || !selectedRateDetails || !selectedShippingRate) {
            return res.status(404).json({
                success: false,
                message: 'Selected rate not found',
                data: []
            });
        }

        // Fetch addresses
        const [toAddress, fromAddress] = await Promise.all([
            Address.findOne({ serviceId: existingOrder.toAddress }),
            Address.findOne({ userId: orderCreatorId, addressType: 'PICKUP', isPrimary: true }),
        ]);

        if (!toAddress || !fromAddress || !fromAddress.serviceId) {
            return res.status(404).json({
                success: false,
                message: 'One or more addresses not found or invalid',
                data: []
            });
        }

        // Create order based on the selected service
        let orderData;
        let buyResponse;
        if (selectedService.toUpperCase() === 'EASYPOST') {
            const easyPostResponse = await createEasyPostOrder(
                existingOrder.toAddress,
                "adr_cbd95662b61211efa0a7ac1f6bc539ae", // client's US from address
                // fromAddress.serviceId,
                existingOrder.packageDimension,
                isSignatureRequired,
                userName,
                existingOrder.shipments
            );
            orderData = mapEasyPostResponse(easyPostResponse);

            // Buy the EasyPost order
            buyResponse = await buyEasyPostOrder(orderData.orderId, selectedRateDetails.provider, selectedRateDetails.service);
            orderData = mapEasyPostResponse(buyResponse);
        } else if (selectedService.toUpperCase() === 'SHIPPO') {
            // Ensure shipments data exists
            if (!existingOrder.shipments) {
                console.error('Missing shipments data in order');
            }

            const shippoCreateResponse = await createShippoOrder(
                toAddress,
                "adr_cbd95662b61211efa0a7ac1f6bc539ae",
                // fromAddress,
                existingOrder.packageDimension,
                existingOrder.shipments,
                isSignatureRequired,
                userName
            );

            // Buy the Shippo order using the correct order ID
            const shippoBuyResponse = await buyShippoOrder(
                shippoCreateResponse.object_id, // Use the correct Shippo order ID
                fromAddress,
                toAddress,
                existingOrder.packageDimension,
                userName,
                isSignatureRequired,
                existingOrder.shipments
            );

            // Map the Shippo responses
            orderData = mapShippoResponse(shippoCreateResponse, shippoBuyResponse);
        } else {
            return res.status(400).json({
                success: false,
                message: 'Unsupported service name',
                data: []
            });
        }

        // Create new AdminOrder
        const newAdminOrder = new AdminOrder({
            _id: formatedOrderId,
            userId: existingOrder.userId,
            orderId: existingOrder._id,
            toAddress: existingOrder.toAddress,
            fromAddress: fromAddress.serviceId,
            serviceName: selectedService.toUpperCase(),
            orderData,
            orderCreatorId,
            postageLabel: orderData.shipments[0].postageLabel,
            trackingCode: orderData.shipments[0].trackingCode,
            price: parseFloat(selectedRateDetails.rate),
            shipmentStatus: 'ORDER_GENERATED',
            selectedRate: selectedRateDetails,
            tracker: orderData.shipments[0].tracker,
            orderType: isAdvancedOrder ? 'ADVANCED' : 'SYSTEM', // Set orderType based on pickupStatus
        });

        // Update the existing Order
        existingOrder.trackingNumber = orderData.shipments[0].trackingCode;

        // Save all changes
        await Promise.all([
            newAdminOrder.save(),
            existingOrder.save(),
        ]);

        // await generateBillAfterOrder(newAdminOrder.userId, newAdminOrder.orderId);

        const responseOrder = newAdminOrder.toObject();
        responseOrder.id = responseOrder._id;
        delete responseOrder._id;

        // Ensure selectedRate and tracker are included in the response
        if (responseOrder.orderData && responseOrder.orderData.shipments && responseOrder.orderData.shipments.length > 0) {
            responseOrder.orderData.shipments[0].selectedRate = selectedRateDetails;
            responseOrder.orderData.shipments[0].tracker = orderData.shipments[0].tracker;
        }
        res.status(200).json({
            success: true,
            message: 'Order created successfully',
            data: responseOrder,
        });

        // Generate bill after order creation

    } catch (error) {
        console.error('Error creating, storing, or buying order:', error);
        res.status(500).json({
            success: false,
            message: 'unable to create order',
            data: [],
            error: error
        });
    }
};