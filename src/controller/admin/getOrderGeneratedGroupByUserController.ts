import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import mongoose, { PipelineStage } from 'mongoose';
import AdminOrder from '../../models/adminOrderModel';

export const getOrderGeneratedGroupByUserController = async (req: Request, res: Response) => {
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
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const { searchText, page = '1', size = '10' } = req.query;
    const currentPage = parseInt(page as string, 10);
    const pageSize = parseInt(size as string, 10);

    try {
        // Create a pipeline to fetch only ORDER_GENERATED shipment status
        const pipeline: PipelineStage[] = [
            {
                $match: {
                    shipmentStatus: 'ORDER_GENERATED',
                    isDeleted: false,
                    orderType: { $in: ['ADVANCED', 'SYSTEM'] }
                }
            },
            {
                $lookup: {
                    from: 'orders',
                    localField: 'orderId',
                    foreignField: '_id',
                    as: 'orderDetails'
                }
            },
            {
                $unwind: {
                    path: '$orderDetails',
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: 'users',
                    localField: 'orderDetails.userId',
                    foreignField: '_id',
                    as: 'senderDetails'
                }
            },
            {
                $unwind: {
                    path: '$senderDetails',
                    preserveNullAndEmptyArrays: true
                }
            },
            // Group by user ID
            {
                $group: {
                    _id: '$senderDetails._id',
                    userName: { $first: '$senderDetails.userName' },
                    email: { $first: '$senderDetails.email' },
                    phoneNumber: { $first: '$senderDetails.phoneNumber' },
                    orders: {
                        $push: {
                            orderId: '$_id',
                            trackingNumber: '$orderDetails.trackingNumber',
                            orderDate: '$orderDate',
                            price: '$orderDetails.price',
                            labelURL: { $ifNull: ['$orderData.shipments.postageLabel.labelUrl', ''] },
                            serviceName: '$serviceName',
                            consignee: '$orderDetails.consignee',
                            packageDimension: '$orderDetails.packageDimension'
                        }
                    },
                    orderCount: { $sum: 1 }
                }
            },
            // Sort by username for easy reading
            // Filter by userName if searchText is provided
            ...(searchText ? [{
                $match: {
                    userName: { $regex: searchText as string, $options: 'i' }
                }
            }] : []),
            {
                $sort: { userName: 1 }
            },
            // Project to format the output
            {
                $project: {
                    _id: 0,
                    userId: '$_id',
                    userName: 1,
                    email: 1,
                    phoneNumber: 1,
                    orders: 1,
                    orderCount: 1
                }
            }
        ];

        // Create a pipeline for counting total results
        const countPipeline = [...pipeline];

        // Execute the count pipeline
        const countResults = await AdminOrder.aggregate(countPipeline).allowDiskUse(true).exec();
        const total = countResults.length;

        // Add pagination to the main pipeline
        pipeline.push(
            { $skip: (currentPage - 1) * pageSize },
            { $limit: pageSize }
        );

        // Execute the main pipeline with pagination
        const results = await AdminOrder.aggregate(pipeline).allowDiskUse(true).exec();

        const totalOrders = countResults.reduce((acc, user) => acc + user.orderCount, 0);
        const totalPages = Math.ceil(total / pageSize);

        res.status(200).json({
            success: true,
            message: searchText
                ? `ORDER_GENERATED orders grouped by user matching "${searchText}" fetched successfully`
                : 'ORDER_GENERATED orders grouped by user fetched successfully',
            data: {
                users: results,
                total: total,
                currentPage: currentPage,
                size: pageSize,
                totalPages: totalPages,
                totalOrders: totalOrders
            },
        });
    } catch (error) {
        console.error('Error fetching ORDER_GENERATED orders:', error);
        res.status(500).json({
            success: false,
            message: 'Error fetching ORDER_GENERATED orders',
            error: error,
            data: []
        });
    }
}; 