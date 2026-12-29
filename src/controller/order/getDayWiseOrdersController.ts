import { Request, Response, NextFunction } from 'express';
import Order from '../../models/orderModel';
import User, { IUser } from '../../models/userModel';
import Address from '../../models/addressModel';
import { validationResult } from 'express-validator';
import mongoose from 'mongoose';

// Helper function to adjust end date to include the full day
function adjustEndDate(dateString: string): Date {
    const date = new Date(dateString);
    date.setHours(23, 59, 59, 999);
    return date;
}

interface IAddress {
    id: string;
    serviceId: string;
    name: string;
    street1: string;
    street2: string;
    city: string;
    state: string;
    zip: string;
    country: string;
    phone: string;
    email: string;
}

interface IOrderDetails {
    toAddress: IAddress;
    fromAddress: IAddress;
    shipments: {
        items: string[];
        category: string;
        quantity: number;
        price: number;
        SKU: string;
        HSNCode: string;
        weight: number;
    };
    packageDimension: {
        length: number;
        width: number;
        height: number;
        weight: number;
    };
    price: number;
    serviceName: string;
    shipmentId?: string;
    trackingNumber?: string;
}

interface IGroupedOrder {
    userName: string;
    email: string;
    phoneNumber: string;
    orderCount: number;
    pickupAddress: {
        // serviceId: string;
        name: string;
        street1: string;
        street2: string;
        city: string;
        state: string;
        zip: string;
        country: string;
        phone: string;
        email: string | null;
    };
}

export const getDayWiseOrdersController = async (req: Request, res: Response, next: NextFunction) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation error',
            errors: errors.array(),
            data: []
        });
    }

    const { startDate, endDate, page = '1', limit = '10', searchText } = req.query;

    try {
        // First, find users matching the search text if provided
        let matchingUserIds: mongoose.Types.ObjectId[] = [];
        if (searchText) {
            const users = await User.find({
                userName: { $regex: searchText as string, $options: 'i' }
            }).select('_id');
            matchingUserIds = users.map(user => user._id as mongoose.Types.ObjectId);
        }

        const query: any = {
            shipmentStatus: 'READY_TO_PICKUP',
            isDeleted: false
        };

        // Add date filters
        if (startDate && endDate) {
            query.orderDate = {
                $gte: new Date(startDate as string),
                $lte: adjustEndDate(endDate as string)
            };
        } else if (startDate) {
            query.orderDate = { $gte: new Date(startDate as string) };
        }

        // Add user filter if searchText was provided
        if (searchText && matchingUserIds.length > 0) {
            query.userId = { $in: matchingUserIds };
        } else if (searchText && matchingUserIds.length === 0) {
            // If searchText was provided but no users found, return empty result
            return res.status(200).json({
                success: true,
                message: 'No matching users found',
                data: {
                    orders: [],
                    pageInfo: {
                        total: 0
                    }
                }
            });
        }

        const pageNumber = parseInt(page as string, 10);
        const limitNumber = parseInt(limit as string, 10);

        const [orders, totalOrders] = await Promise.all([
            Order.find(query)
                .lean()
                .exec(),
            Order.countDocuments(query)
        ]);

        const userIds = [...new Set(orders.map(order => order.userId.toString()))];

        const [users, pickupAddresses] = await Promise.all([
            User.find({ _id: { $in: userIds } })
                .select('userName email phoneNumber')
                .lean()
                .exec(),
            Address.find({
                userId: { $in: userIds },
                addressType: 'PICKUP',
                isPrimary: true,
                isDeleted: false
            }).lean().exec()
        ]);

        const userMap = users.reduce<Record<string, any>>((acc, user) => {
            acc[user._id.toString()] = user;
            return acc;
        }, {});

        const pickupAddressMap = pickupAddresses.reduce<Record<string, any>>((acc, address) => {
            acc[address.userId.toString()] = address.serviceData;
            return acc;
        }, {});

        const orderCountsByUser = orders.reduce<Record<string, number>>((acc, order) => {
            const userId = order.userId.toString();
            acc[userId] = (acc[userId] || 0) + 1;
            return acc;
        }, {});

        const groupedOrders: IGroupedOrder[] = userIds.map((userId: string | number) => {
            const user = userMap[userId];
            const pickupAddress = pickupAddressMap[userId];

            return {
                userId:userId,
                userName: user.userName,
                email: user.email,
                phoneNumber: user.phoneNumber,
                orderCount: orderCountsByUser[userId] || 0,
                pickupAddress: {
                    name: pickupAddress?.name || '',
                    street1: pickupAddress?.street1 || '',
                    street2: pickupAddress?.street2 || '',
                    city: pickupAddress?.city || '',
                    state: pickupAddress?.state || '',
                    zip: pickupAddress?.zip || '',
                    country: pickupAddress?.country || '',
                    phone: pickupAddress?.phone || '',
                    email: pickupAddress?.email || null
                }
            };
        }).filter(order => order.orderCount > 0);

        res.status(200).json({
            success: true,
            message: 'Orders fetched successfully',
            data: {
                orders: groupedOrders,
                pageInfo: {
                    total: totalOrders
                }
            }
        });
    } catch (error) {
        console.error('Error in getDayWiseOrdersController:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
            data: []
        });
    }
};
