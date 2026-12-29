import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import mongoose, { PipelineStage } from 'mongoose';
import AdminOrder from '../../models/adminOrderModel';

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

export const getAllOrderController = async (req: Request, res: Response) => {
    // console.time('API execution time');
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

    const {
        page = '1',
        limit = '10',
        sort = 'desc',
        orderType = '',
        orderStatus = '',
        service = '',
        orderId,
        startDate,
        endDate,
        searchText = '',
    } = req.query;

    try {
        const sortOrder = sort === 'asc' ? 1 : -1;
        const pageNumber = Number(page);
        const limitNumber = Number(limit);
        const skip = (pageNumber - 1) * limitNumber;

        // Define a lean initial match stage that leverages indexes
        const initialMatchStage: any = { isDeleted: false };

        // Add indexed fields to the initial match
        if (orderType) initialMatchStage.shipmentStatus = orderType;
        if (orderStatus) initialMatchStage.orderType = orderStatus;
        if (service) initialMatchStage.serviceName = service;
        if (startDate && endDate) {
            initialMatchStage.orderDate = {
                $gte: new Date(startDate as string),
                $lte: adjustEndDate(endDate as string)
            };
        }

        // Phase 1: Get just the IDs of matching documents with minimal processing
        const idSelectionPipeline: PipelineStage[] = [
            { $match: initialMatchStage }
        ];

        // Apply search filter if present - Add necessary lookups first
        if (searchText) {
            // Add lookups needed for searching
            idSelectionPipeline.push(
                // Lookup for related order details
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
                // Lookup for sender details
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
                }
            );

            // Now apply the search filter
            const searchRegex = new RegExp(escapeRegExp(searchText as string), 'i');
            idSelectionPipeline.push({
                $match: {
                    $or: [
                        { 'orderId': searchRegex },
                        { 'senderDetails.userName': searchRegex },
                        { 'orderDetails.trackingNumber': searchRegex },
                        { 'orderDetails.consignee': searchRegex }
                    ]
                }
            });
        }

        // Sort and project only IDs
        idSelectionPipeline.push(
            { $sort: { orderDate: sortOrder } },
            { $project: { _id: 1 } }
        );

        // Apply pagination
        idSelectionPipeline.push(
            { $skip: skip },
            { $limit: limitNumber }
        );

        // Count pipeline (simplified to just get the count)
        const countPipeline: PipelineStage[] = [
            { $match: initialMatchStage }
        ];

        // Add lookups for search in count pipeline if needed
        if (searchText) {
            // Add lookups needed for searching
            countPipeline.push(
                // Lookup for related order details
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
                // Lookup for sender details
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
                }
            );

            const searchRegex = new RegExp(escapeRegExp(searchText as string), 'i');
            countPipeline.push({
                $match: {
                    $or: [
                        { 'orderId': searchRegex },
                        { 'senderDetails.userName': searchRegex },
                        { 'orderDetails.trackingNumber': searchRegex },
                        { 'orderDetails.consignee': searchRegex }
                    ]
                }
            });
        }

        // Add count stage
        countPipeline.push({ $count: 'total' });

        // Execute the ID selection and count pipelines in parallel
        // console.time('Phase 1: ID selection');
        const [selectedIds, totalOrdersResult] = await Promise.all([
            AdminOrder.aggregate(idSelectionPipeline).allowDiskUse(true).exec(),
            AdminOrder.aggregate(countPipeline).allowDiskUse(true).exec()
        ]);
        // console.timeEnd('Phase 1: ID selection');

        const totalOrders = totalOrdersResult.length > 0 ? totalOrdersResult[0].total : 0;

        // If no results, return early
        if (selectedIds.length === 0) {
            // console.timeEnd('API execution time');
            return res.status(200).json({
                success: true,
                message: 'No orders found',
                data: {
                    orders: [],
                    pageInfo: {
                        total: totalOrders,
                        currentPage: pageNumber,
                        size: limitNumber
                    },
                },
            });
        }

        // Extract the IDs
        const orderIds = selectedIds.map(doc => doc._id);

        // Phase 2: Fetch complete data just for the selected IDs
        // console.time('Phase 2: Detailed data fetching');
        const detailedPipeline: PipelineStage[] = [
            {
                $match: {
                    _id: { $in: orderIds }
                }
            },
            // Re-sort to maintain original order
            { $sort: { orderDate: sortOrder } },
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
            {
                $lookup: {
                    from: 'addresses',
                    let: { toAddressId: '$orderDetails.toAddress' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$serviceId', '$$toAddressId'] }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'receiverDetails'
                }
            },
            {
                $unwind: {
                    path: '$receiverDetails',
                    preserveNullAndEmptyArrays: true
                }
            },
            // Continue with less critical lookups
            {
                $lookup: {
                    from: 'addresses',
                    let: { fromAddressId: '$orderDetails.fromAddress' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$serviceId', '$$fromAddressId'] }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'senderAddress'
                }
            },
            {
                $lookup: {
                    from: 'shippingrates',
                    let: { orderId: '$orderDetails._id' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$orderId', '$$orderId'] }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'shippingRate'
                }
            }
        ];

        // Final projection with all fields
        detailedPipeline.push({
            $project: {
                _id: 1,
                receiverDetails: {
                    $cond: {
                        if: { $ne: [{ $type: '$receiverDetails' }, 'missing'] },
                        then: {
                            id: '$receiverDetails._id',
                            serviceId: '$receiverDetails.serviceId',
                            name: {
                                $ifNull: [
                                    {
                                        $cond: [
                                            {
                                                $or: [
                                                    { $eq: ['$receiverDetails.serviceData.name', ''] },
                                                    { $eq: ['$receiverDetails.serviceData.name', null] }
                                                ]
                                            },
                                            '$orderDetails.consignee',
                                            '$receiverDetails.serviceData.name'
                                        ]
                                    },
                                    '$orderDetails.consignee'
                                ]
                            },
                            street1: '$receiverDetails.serviceData.street1',
                            street2: '$receiverDetails.serviceData.street2',
                            city: '$receiverDetails.serviceData.city',
                            state: '$receiverDetails.serviceData.state',
                            zip: '$receiverDetails.serviceData.zip',
                            country: '$receiverDetails.serviceData.country',
                            phone: '$receiverDetails.serviceData.phone',
                            email: '$receiverDetails.serviceData.email'
                        },
                        else: null
                    }
                },
                senderDetails: {
                    $cond: {
                        if: { $ne: [{ $type: '$senderDetails' }, 'missing'] },
                        then: {
                            id: '$senderDetails._id',
                            userName: '$senderDetails.userName',
                            email: '$senderDetails.email',
                            phoneNumber: '$senderDetails.phoneNumber',
                            address: {
                                $cond: {
                                    if: { $ne: [{ $type: '$senderAddress' }, 'missing'] },
                                    then: {
                                        $cond: {
                                            if: { $isArray: '$senderAddress' },
                                            then: {
                                                id: { $arrayElemAt: ['$senderAddress._id', 0] },
                                                serviceId: { $arrayElemAt: ['$senderAddress.serviceId', 0] },
                                                name: { $arrayElemAt: ['$senderAddress.serviceData.name', 0] },
                                                street1: { $arrayElemAt: ['$senderAddress.serviceData.street1', 0] },
                                                street2: { $arrayElemAt: ['$senderAddress.serviceData.street2', 0] },
                                                city: { $arrayElemAt: ['$senderAddress.serviceData.city', 0] },
                                                state: { $arrayElemAt: ['$senderAddress.serviceData.state', 0] },
                                                zip: { $arrayElemAt: ['$senderAddress.serviceData.zip', 0] },
                                                country: { $arrayElemAt: ['$senderAddress.serviceData.country', 0] },
                                                phone: { $arrayElemAt: ['$senderAddress.serviceData.phone', 0] },
                                                email: { $arrayElemAt: ['$senderAddress.serviceData.email', 0] }
                                            },
                                            else: null
                                        }
                                    },
                                    else: null
                                }
                            }
                        },
                        else: null
                    }
                },
                orderDetails: {
                    userOrderId: '$orderId',
                    userOrderPrice: '$orderDetails.price',
                    serviceName: '$serviceName',
                    orderDate: '$orderDate',
                    shippingDate: '$shippingDate',
                    price: '$price',
                    shipmentStatus: '$shipmentStatus',
                    pickupStatus: '$orderDetails.pickupStatus',
                    orderType: '$orderType',
                    invoiced: '$invoiced',
                    orderData: '$orderData',
                    shipments: '$orderDetails.shipments',
                    trackingNumber: '$orderDetails.trackingNumber',
                    labelUrl: '$orderDetails.labelUrl',
                    packageDimension: '$orderDetails.packageDimension',
                    discrepancyStatus: '$orderDetails.discrepancyStatus',
                    discrepancyCharge: '$orderDetails.discrepancyCharge',
                    isSignature: '$orderDetails.isSignature',
                    note: '$orderDetails.note',
                    consignee: '$orderDetails.consignee',
                    selectedService: {
                        $cond: {
                            if: { $ifNull: ['$shippingRate', false] },
                            then: {
                                $let: {
                                    vars: {
                                        selectedRate: { $arrayElemAt: ['$shippingRate.selectedRate', 0] }
                                    },
                                    in: {
                                        service: '$$selectedRate.service',
                                        estimatedDays: null // Simplified to avoid additional lookups
                                    }
                                }
                            },
                            else: {
                                service: '$serviceName',
                                estimatedDays: null
                            }
                        }
                    }
                }
            }
        });

        // Execute the detailed pipeline
        const orders = await AdminOrder.aggregate(detailedPipeline).allowDiskUse(true).exec();
        // console.timeEnd('Phase 2: Detailed data fetching');

        // Transform the orders to rename _id to id
        const transformedOrders = orders.map(order => ({
            ...order,
            orderId: order._id,
            _id: undefined // This will remove the _id field
        }));

        // console.timeEnd('API execution time');

        res.status(200).json({
            success: true,
            message: 'Orders fetched successfully',
            data: {
                orders: transformedOrders,
                pageInfo: {
                    total: totalOrders,
                    currentPage: pageNumber,
                    size: limitNumber
                },
            },
        });
    } catch (error) {
        console.error('Error fetching orders:', error);
        // console.timeEnd('API execution time');

        res.status(500).json({
            success: false,
            message: 'Error fetching orders',
            error: error,
            data: [],
            pageInfo: {
                total: 0,
                currentPage: 0,
                size: 0
            },
        });
    }
};

// Add this comment as a guide for database indexing
/*
 * IMPORTANT: For optimal performance, ensure the following indexes are created in MongoDB:
 * 
 * In the AdminOrder collection:
 * - { isDeleted: 1 }
 * - { orderDate: 1 }
 * - { shipmentStatus: 1 }
 * - { orderType: 1 }
 * - { serviceName: 1 }
 * - { orderId: 1 }
 * - { isDeleted: 1, orderDate: 1 }  // Compound index for common query patterns
 * 
 * In the Orders collection:
 * - { _id: 1 }
 * - { userId: 1 }
 * - { trackingNumber: 1 }
 * - { consignee: 1 }
 * 
 * In the Users collection:
 * - { _id: 1 }
 * - { userName: 1 }
 * 
 * In the Addresses collection:
 * - { serviceId: 1 }
 * - { 'serviceData.name': 1 }
 * 
 * In the ShippingRates collection:
 * - { orderId: 1 }
 * 
 * Use the following command to create an index:
 * db.collection.createIndex({ field: 1 })
 * 
 * For compound indexes:
 * db.adminorders.createIndex({ isDeleted: 1, orderDate: 1 })
 */