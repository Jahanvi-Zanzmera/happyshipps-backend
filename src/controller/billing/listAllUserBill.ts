import { Request, Response } from 'express';
import BillingModel, {IBilling}  from '../../models/billingModels';
import { JwtPayload } from 'jsonwebtoken';
import Address from '../../models/addressModel';
import Order from '../../models/orderModel';
import mongoose from 'mongoose';

// Add the same interfaces from admin controller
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

export const listAllUserBill = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const userId = (req.user as JwtPayload).userId;
        const { status, page = 1, limit = 10 } = req.query;
        const skip = (Number(page) - 1) * Number(limit);

        const filter: any = { userId };
        if (status) {
            filter.status = status.toString().toUpperCase();
        }

        // Get user's primary pickup address
        const userAddress = await Address.findOne({
            userId,
            addressType: 'PICKUP',
            isPrimary: true,
            isDeleted: false
        }).lean();

        // Get admin's primary pickup address
        const adminAddress = await Address.aggregate([
            {
                $lookup: {
                    from: 'users',
                    localField: 'userId',
                    foreignField: '_id',
                    as: 'user'
                }
            },
            {
                $match: {
                    addressType: 'PICKUP',
                    isPrimary: true,
                    isDeleted: false,
                    'user.role': 'ADMIN'
                }
            },
            {
                $unwind: '$user'
            },
            {
                $project: {
                    _id: 1,
                    userId: '$user._id',
                    userName: '$user.userName',
                    email: '$user.email',
                    phoneNumber: '$user.phoneNumber',
                    serviceData: 1
                }
            }
        ]).exec();

        const validAdminAddress = adminAddress.length > 0 ? adminAddress[0] : null;

        const bills = await BillingModel.find(filter)
            .populate<{ userId: { _id: string; userName: string; email: string; phoneNumber: string } }>('userId', 'userName email phoneNumber')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(Number(limit))
            .lean();

        const transformedBills = await Promise.all(bills.map(async bill => {
            // Get orders for this bill
            const orders = await Order.find({ 
                _id: { $in: bill.orders },
                isDeleted: false 
            }).lean();

            const orderDetails = await Promise.all(orders.map(async order => {
                // Get shipping rate details for this order
                const shippingRate = (await mongoose.model('ShippingRate').findOne({ 
                    orderId: order._id,
                    selectedRate: { $exists: true }
                }).lean()) as unknown as ShippingRateDocument;

                // Get delivery address details
                const deliveryAddress = await Address.findOne({
                    serviceId: order.toAddress,
                    addressType: 'DELIVERY',
                    isDeleted: false
                }).lean();

                // Get selected rate details
                const selectedRate = shippingRate?.selectedRate || {};
                const rateProvider = selectedRate.service?.toLowerCase();
                let selectedRateDetails: RateDetails | null = null;
                
                if (rateProvider && shippingRate?.rates?.[rateProvider]) {
                    selectedRateDetails = shippingRate.rates[rateProvider].find(
                        rate => rate.id === selectedRate.rateId
                    ) || null;
                }

                return {
                    orderId: order._id,
                    orderDate: order.orderDate,
                    trackingNumber: order.trackingNumber,
                    discrepancyCharge: order.discrepancyCharge || 0,
                    signatureCharge: order.signatureCharge || 0,
                    category: order.shipments.category,
                    quantity: order.shipments.quantity,
                    billableWeight: order.billableWeight,
                    serviceName: selectedRateDetails?.service || selectedRate.service || order.serviceName || '',
                    carrier: selectedRateDetails?.provider || selectedRate.carrier || order.serviceName || '',
                    amount: order.price,
                    totalFreightCharge: (order.discrepancyCharge || 0) + (order.signatureCharge || 0),
                    consignee: (deliveryAddress?.serviceData as ServiceData)?.name || order.consignee || '',
                    country: (deliveryAddress?.serviceData as ServiceData)?.country || ''
                };
            }));

            return {
                billingPeriod: bill.billingPeriod,
                billId: bill._id,
                billedTo: {
                    userId: bill.userId._id,
                    userName: bill.userId.userName,
                    email: bill.userId.email,
                    phoneNumber: bill.userId.phoneNumber,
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
                billedFrom: validAdminAddress ? {
                    userId: validAdminAddress.userId,
                    userName: validAdminAddress.userName,
                    email: validAdminAddress.email,
                    phoneNumber: validAdminAddress.phoneNumber,
                    name: (validAdminAddress.serviceData as ServiceData)?.name,
                    street1: (validAdminAddress.serviceData as ServiceData)?.street1,
                    street2: (validAdminAddress.serviceData as ServiceData)?.street2,
                    city: (validAdminAddress.serviceData as ServiceData)?.city,
                    state: (validAdminAddress.serviceData as ServiceData)?.state,
                    zip: (validAdminAddress.serviceData as ServiceData)?.zip,
                    country: (validAdminAddress.serviceData as ServiceData)?.country,
                } : null,
                orders: orderDetails,
                billingDate: bill.billingDate,
                dueDate: bill.dueDate,
                services: bill.services.map(service => ({
                    serviceName: service.serviceName,
                    carrier: service.carrier,
                    totalAmount: service.totalAmount,
                    count: service.count
                })),
                totalAmount: bill.totalAmount,
                status: bill.status,
                amountReceived: bill.amountReceived,
                payableAmount: bill.payableAmount,
                totalFreightCharge: bill.totalFreightCharge,
                paidAmount: bill.paidAmount,
                pendingAmount: bill.pendingAmount,
                receiveDate: bill.updatedAt 
            };
        }));

        const totalCount = await BillingModel.countDocuments(filter);

        return res.status(200).json({
            success: true,
            message: "Bills fetched successfully",
            data: {
                bills: transformedBills,
                pageInfo: {
                    total: totalCount,
                    currentPage: Number(page),
                    size: Number(limit)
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

