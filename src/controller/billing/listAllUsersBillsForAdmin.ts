import { Request, Response } from 'express';
import BillingModel, { IBilling } from '../../models/billingModels';
import { JwtPayload } from 'jsonwebtoken';
import Address from '../../models/addressModel';
import Order, { IOrder } from '../../models/orderModel';
import User from '../../models/userModel';
import mongoose, { PipelineStage } from 'mongoose';

// Helper function to adjust end date to include the full day
function adjustEndDate(dateString: string): Date {
    const date = new Date(dateString);
    date.setHours(23, 59, 59, 999);
    return date;
}

// Helper function to escape special characters in regex
function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Add these interfaces at the top with other imports
interface ServiceData {
    name?: string;
    street1?: string;
    street2?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
    phone?: string;
    email?: string;
}

interface SelectedRate {
    service?: string;
    carrier?: string;
    rateId?: string;
}

interface RateDetails {
    id: string;
    service: string;
    provider: string;
}

interface ShippingRateDocument {
    orderId: string;
    selectedRate?: SelectedRate;
    rates?: {
        [key: string]: RateDetails[];
    };
}

export const listAllUsersBillsForAdmin = async (req: Request, res: Response) => {
    // console.time('API execution time');

    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized',
            data: []
        });
    }

    try {
        const adminId = (req.user as JwtPayload).userId;
        const {
            status,
            userId,
            page = 1,
            limit = 10,
            startDate,
            endDate,
            searchText = ''
        } = req.query;

        const pageNumber = Number(page);
        const limitNumber = Number(limit);
        const skip = (pageNumber - 1) * limitNumber;

        // PHASE 1: Build the initial match filter - optimized for index usage
        const initialMatch: any = {};

        if (status) {
            initialMatch.status = status.toString().toUpperCase();
        }
        if (userId) {
            initialMatch.userId = new mongoose.Types.ObjectId(userId as string);
        }
        if (startDate && endDate) {
            initialMatch.billingDate = {
                $gte: new Date(startDate as string),
                $lte: adjustEndDate(endDate as string)
            };
        }

        // PHASE 1A: If we have search text, prepare the search conditions
        let searchCondition = null;
        if (searchText) {
            // console.time('Search preparation');
            const searchRegex = new RegExp(escapeRegExp(searchText as string), 'i');

            // Get users and orders matching search in parallel (with minimal projection)
            const [userIds, orderIds] = await Promise.all([
                User.find({
                    $or: [
                        { userName: searchRegex },
                        { email: searchRegex },
                        { phoneNumber: searchRegex }
                    ]
                }).select('_id').lean(),

                Order.find({
                    $or: [
                        { _id: searchRegex },
                        { trackingNumber: searchRegex }
                    ]
                }).select('_id').lean()
            ]);

            searchCondition = {
                $or: [
                    { userId: { $in: userIds.map(u => u._id) } },
                    { orders: { $in: orderIds.map(o => o._id) } },
                    { _id: searchRegex }
                ]
            };
            // console.timeEnd('Search preparation');
        }

        // Apply search condition if it exists
        if (searchCondition) {
            initialMatch.$or = searchCondition.$or;
        }

        // PHASE 2: Fast ID selection query with minimal projection (just _id)
        // console.time('Phase 1: ID selection');
        const idSelectionPipeline: PipelineStage[] = [
            { $match: initialMatch },
            { $sort: { createdAt: -1 } },
            { $project: { _id: 1 } },
            { $skip: skip },
            { $limit: limitNumber }
        ];

        // Count pipeline - run in parallel with ID selection
        const countPipeline: PipelineStage[] = [
            { $match: initialMatch },
            { $count: 'total' }
        ];

        // Execute both pipelines in parallel
        const [selectedIds, countResult] = await Promise.all([
            BillingModel.aggregate(idSelectionPipeline).allowDiskUse(true),
            BillingModel.aggregate(countPipeline).allowDiskUse(true)
        ]);
        // console.timeEnd('Phase 1: ID selection');

        const total = countResult.length > 0 ? countResult[0].total : 0;

        // Early return if no bills found
        if (selectedIds.length === 0) {
            // console.timeEnd('API execution time');
            return res.status(200).json({
                success: true,
                message: "No bills found",
                data: {
                    bills: [],
                    pageInfo: {
                        total,
                        currentPage: pageNumber,
                        size: limitNumber
                    }
                }
            });
        }

        // Extract the selected IDs
        const billIds = selectedIds.map(doc => doc._id);

        // PHASE 3: Detailed data fetch just for the selected IDs
        // console.time('Phase 2: Detailed data fetching');
        const detailedPipeline: PipelineStage[] = [
            { $match: { _id: { $in: billIds } } },
            { $sort: { createdAt: -1 } },
            {
                $lookup: {
                    from: 'users',
                    localField: 'userId',
                    foreignField: '_id',
                    as: 'userDetails'
                }
            },
            { $unwind: '$userDetails' },
            {
                $project: {
                    _id: 1,
                    userId: '$userDetails._id',
                    'userDetails.userName': 1,
                    'userDetails.email': 1,
                    'userDetails.phoneNumber': 1,
                    orders: 1,
                    billingPeriod: 1,
                    billingDate: 1,
                    dueDate: 1,
                    services: 1,
                    totalAmount: 1,
                    status: 1,
                    amountReceived: 1,
                    payableAmount: 1,
                    totalFreightCharge: 1,
                    paidAmount: 1,
                    pendingAmount: 1,
                    updatedAt: 1,
                    paymentHistory: 1,
                    paymentMode: 1
                }
            }
        ];

        const billsWithBasicInfo = await BillingModel.aggregate(detailedPipeline).allowDiskUse(true);

        // PHASE 4: Extract unique IDs for batch fetching related data
        const uniqueUserIds = [...new Set(billsWithBasicInfo.map(bill => bill.userId.toString()))];
        const allOrderIds = billsWithBasicInfo.flatMap(bill => bill.orders || []);
        const uniqueOrderIds = [...new Set(allOrderIds)];

        // PHASE 5: Parallel batch fetching of all related data
        // console.time('Related data fetch');
        const [userAddresses, adminAddress, orders, shippingRates] = await Promise.all([
            // Fetch relevant user addresses
            Address.find({
                userId: { $in: uniqueUserIds },
                addressType: 'PICKUP',
                isPrimary: true,
                isDeleted: false
            }).select('userId serviceData').lean(),

            // Get admin address
            Address.findOne({
                userId: adminId,
                addressType: 'PICKUP',
                isPrimary: true,
                isDeleted: false
            }).populate('userId', 'userName email phoneNumber').lean(),

            // Fetch order details
            Order.find({
                _id: { $in: uniqueOrderIds },
                isDeleted: false
            }).select('_id orderDate trackingNumber discrepancyCharge signatureCharge shipments billableWeight serviceName price consignee toAddress').lean(),

            // Get shipping rates
            mongoose.model('ShippingRate').find({
                orderId: { $in: uniqueOrderIds },
                selectedRate: { $exists: true }
            }).select('orderId selectedRate rates').lean()
        ]);

        // Extract delivery address IDs
        const deliveryAddressIds = orders
            .filter(order => order.toAddress)
            .map(order => order.toAddress);

        // Fetch delivery addresses if needed
        const deliveryAddresses = deliveryAddressIds.length > 0 ?
            await Address.find({
                serviceId: { $in: deliveryAddressIds },
                addressType: 'DELIVERY',
                isDeleted: false
            }).select('serviceId serviceData').lean() :
            [];
        // console.timeEnd('Related data fetch');

        // PHASE 6: Create lookup maps for efficient joining
        const userAddressMap: any = {};
        userAddresses.forEach(address => {
            userAddressMap[address.userId.toString()] = address;
        });

        const orderMap: any = {};
        orders.forEach(order => {
            orderMap[order._id.toString()] = order;
        });

        const shippingRateMap: any = {};
        shippingRates.forEach(rate => {
            shippingRateMap[rate.orderId.toString()] = rate;
        });

        const deliveryAddressMap: any = {};
        deliveryAddresses.forEach(address => {
            if (address.serviceId) {
                deliveryAddressMap[address.serviceId.toString()] = address;
            }
        });

        // PHASE 7: Transform data for response
        // console.time('Data transformation');
        const transformedBills = billsWithBasicInfo.map(bill => {
            const userAddress = userAddressMap[bill.userId.toString()];

            // Process orders for this bill
            const orderDetails = (bill.orders || []).map((orderId: any) => {
                const order = orderMap[orderId.toString()];
                if (!order) return null;

                const shippingRate = shippingRateMap[orderId.toString()];
                const deliveryAddress = order.toAddress ? deliveryAddressMap[order.toAddress.toString()] : null;

                // Process selected rate details
                const selectedRate = shippingRate?.selectedRate || {};
                const rateProvider = selectedRate.service?.toLowerCase();
                let selectedRateDetails = null;

                if (rateProvider && shippingRate?.rates?.[rateProvider]) {
                    selectedRateDetails = shippingRate.rates[rateProvider].find(
                        (rate: any) => rate.id === selectedRate.rateId
                    ) || null;
                }

                return {
                    orderId: order._id,
                    orderDate: order.orderDate,
                    trackingNumber: order.trackingNumber,
                    discrepancyCharge: order.discrepancyCharge || 0,
                    signatureCharge: order.signatureCharge || 0,
                    category: order.shipments?.category,
                    quantity: order.shipments?.quantity,
                    billableWeight: order.billableWeight,
                    serviceName: selectedRateDetails?.service || selectedRate.service || order.serviceName || '',
                    carrier: order.serviceName || '',
                    amount: order.price,
                    totalFreightCharge: (order.discrepancyCharge || 0) + (order.signatureCharge || 0),
                    consignee: (deliveryAddress?.serviceData as ServiceData)?.name || order.consignee || '',
                    country: (deliveryAddress?.serviceData as ServiceData)?.country || ''
                };
            }).filter(Boolean);

            return {
                billingPeriod: bill.billingPeriod,
                billId: bill._id,
                billedTo: {
                    userId: bill.userId,
                    userName: bill.userDetails.userName,
                    email: bill.userDetails.email,
                    phoneNumber: bill.userDetails.phoneNumber,
                    address: userAddress ? {
                        name: (userAddress.serviceData as ServiceData)?.name,
                        street1: (userAddress.serviceData as ServiceData)?.street1,
                        street2: (userAddress.serviceData as ServiceData)?.street2,
                        city: (userAddress.serviceData as ServiceData)?.city,
                        state: (userAddress.serviceData as ServiceData)?.state,
                        zip: (userAddress.serviceData as ServiceData)?.zip,
                        country: (userAddress.serviceData as ServiceData)?.country,
                    } : null
                },
                billedFrom: adminAddress ? {
                    userId: adminAddress.userId._id,
                    userName: (adminAddress.userId as any).userName,
                    email: (adminAddress.userId as any).email,
                    phoneNumber: (adminAddress.userId as any).phoneNumber,
                    name: (adminAddress.serviceData as ServiceData)?.name,
                    street1: (adminAddress.serviceData as ServiceData)?.street1,
                    street2: (adminAddress.serviceData as ServiceData)?.street2,
                    city: (adminAddress.serviceData as ServiceData)?.city,
                    state: (adminAddress.serviceData as ServiceData)?.state,
                    zip: (adminAddress.serviceData as ServiceData)?.zip,
                    country: (adminAddress.serviceData as ServiceData)?.country,
                } : null,
                orders: orderDetails,
                billingDate: bill.billingDate,
                dueDate: bill.dueDate,
                services: bill.services?.map((service: any) => ({
                    serviceName: service.serviceName,
                    carrier: service.carrier,
                    totalAmount: service.totalAmount,
                    count: service.count
                })) || [],
                totalAmount: bill.totalAmount,
                status: bill.status,
                amountReceived: bill.amountReceived,
                payableAmount: bill.payableAmount,
                totalFreightCharge: bill.totalFreightCharge,
                paidAmount: bill.paidAmount,
                pendingAmount: bill.pendingAmount,
                paymentHistory: bill.paymentHistory || [],
                paymentMode: bill.paymentMode
            };
        });
        // console.timeEnd('Data transformation');

        // console.timeEnd('API execution time');

        return res.status(200).json({
            success: true,
            message: "Bills fetched successfully",
            data: {
                bills: transformedBills,
                pageInfo: {
                    total,
                    currentPage: pageNumber,
                    size: limitNumber
                }
            }
        });

    } catch (error) {
        console.error('Error fetching bills:', error);
        return res.status(500).json({
            success: false,
            message: 'Error fetching bills',
            data: {
                bills: [],
                pageInfo: {
                    total: 0,
                    currentPage: 0,
                    size: 0
                }
            }
        });
    }
};