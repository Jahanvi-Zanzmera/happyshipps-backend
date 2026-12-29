import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import mongoose, { PipelineStage } from 'mongoose';
import Order from '../../models/orderModel';

// Helper function to adjust end date to include the full day
function adjustEndDate(dateString: string): Date {
    const date = new Date(dateString);
    date.setHours(23, 59, 59, 999);
    return date;
}

export const fetchAllOrdersController = async (req: Request, res: Response) => {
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

    const { userId } = req.params;
    const {
        page = '1',
        limit = '10',
        sort = 'desc',
        orderType = '',
        pickupType = '',
        service = '',
        orderId,
        status,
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
        if (userId && mongoose.Types.ObjectId.isValid(userId)) {
            initialMatchStage.userId = new mongoose.Types.ObjectId(userId);
        }

        if (orderType === 'ADMIN') {
            initialMatchStage.shipmentStatus = { $in: ['READY_TO_PICKUP', 'MANIFEST'] };
        } else if (orderType) {
            initialMatchStage.shipmentStatus = orderType;
        }

        if (pickupType) initialMatchStage.pickupStatus = pickupType;
        if (service) initialMatchStage.serviceName = service;
        if (status && status !== 'all') initialMatchStage.shipmentStatus = status;

        if (startDate && endDate) {
            initialMatchStage.orderDate = {
                $gte: new Date(startDate as string),
                $lte: adjustEndDate(endDate as string)
            };
        }

        // If we're looking for a specific order ID, no need for pagination
        if (orderId) {
            initialMatchStage._id = orderId;
        }

        // Phase 1: Get just the IDs of matching documents with minimal processing
        // console.time('Phase 1: ID selection');

        // Build ID selection pipeline
        const idSelectionPipeline: PipelineStage[] = [
            { $match: initialMatchStage }
        ];

        // Add lookup for admin orders when orderType is ADMIN
        if (orderType === 'ADMIN') {
            idSelectionPipeline.push(
                {
                    $lookup: {
                        from: 'adminorders',
                        let: { orderId: '$_id' },
                        pipeline: [
                            {
                                $match: {
                                    $expr: {
                                        $and: [
                                            { $eq: ['$orderId', '$$orderId'] },
                                        ]
                                    }
                                }
                            }
                        ],
                        as: 'adminOrder'
                    }
                },
                // Exclude orders that exist in admin orders
                {
                    $match: {
                        $expr: { $eq: [{ $size: '$adminOrder' }, 0] }
                    }
                }
            );
        }

        // Apply search filter if present - Add necessary lookups first
        if (searchText) {
            // Add lookups needed for searching
            idSelectionPipeline.push(
                // Lookup for sender details
                {
                    $lookup: {
                        from: 'users',
                        localField: 'userId',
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
                        { '_id': searchRegex },
                        { 'trackingNumber': searchRegex },
                        { 'senderDetails.userName': searchRegex },
                        { 'consignee': searchRegex }
                    ]
                }
            });
        }

        // Sort and project only IDs
        idSelectionPipeline.push(
            { $sort: { createdAt: sortOrder } },
            { $project: { _id: 1 } }
        );

        // Apply pagination if not searching for a specific order
        if (!orderId) {
            idSelectionPipeline.push(
                { $skip: skip },
                { $limit: limitNumber }
            );
        }

        // Count pipeline for pagination info
        const countPipeline: PipelineStage[] = [
            { $match: initialMatchStage }
        ];

        // Add admin order lookup to count pipeline if needed
        if (orderType === 'ADMIN') {
            countPipeline.push(
                {
                    $lookup: {
                        from: 'adminorders',
                        let: { orderId: '$_id' },
                        pipeline: [
                            {
                                $match: {
                                    $expr: {
                                        $and: [
                                            { $eq: ['$orderId', '$$orderId'] },
                                        ]
                                    }
                                }
                            }
                        ],
                        as: 'adminOrder'
                    }
                },
                {
                    $match: {
                        $expr: { $eq: [{ $size: '$adminOrder' }, 0] }
                    }
                }
            );
        }

        // Add lookups for search in count pipeline if needed
        if (searchText) {
            // Add lookups needed for searching
            countPipeline.push(
                // Lookup for sender details
                {
                    $lookup: {
                        from: 'users',
                        localField: 'userId',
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
                        { '_id': searchRegex },
                        { 'trackingNumber': searchRegex },
                        { 'senderDetails.userName': searchRegex },
                        { 'consignee': searchRegex }
                    ]
                }
            });
        }

        // Add count stage
        countPipeline.push({ $count: 'total' });

        // Execute phase 1 in parallel
        const [selectedIds, totalOrdersResult] = await Promise.all([
            Order.aggregate(idSelectionPipeline).allowDiskUse(true).exec(),
            orderId ? [{ total: 1 }] : Order.aggregate(countPipeline).allowDiskUse(true).exec()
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
                    pageInfo: orderId ? undefined : {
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
        //          console.time('Phase 2: Detailed data fetching');
        const detailedPipeline: PipelineStage[] = [
            {
                $match: {
                    _id: { $in: orderIds }
                }
            },
            // Re-sort to maintain original order
            { $sort: { createdAt: sortOrder } },
            // Add lookups for admin's address
            {
                $lookup: {
                    from: 'users',
                    pipeline: [
                        {
                            $match: {
                                role: 'ADMIN',
                                isDeleted: false
                            }
                        }
                    ],
                    as: 'adminUser'
                }
            },
            {
                $unwind: {
                    path: '$adminUser',
                    preserveNullAndEmptyArrays: true
                }
            },
            {
                $lookup: {
                    from: 'addresses',
                    let: { adminId: '$adminUser._id' },
                    pipeline: [
                        {
                            $match: {
                                $expr: {
                                    $and: [
                                        { $eq: ['$userId', '$$adminId'] },
                                        { $eq: ['$addressType', 'PICKUP'] },
                                        { $eq: ['$isPrimary', true] },
                                        { $eq: ['$isDeleted', false] }
                                    ]
                                }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'adminAddress'
                }
            },
            // Lookup sender details
            {
                $lookup: {
                    from: 'users',
                    localField: 'userId',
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
            // Lookup receiver details
            {
                $lookup: {
                    from: 'addresses',
                    let: { toAddressId: '$toAddress' },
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
            }
        ];

        // Continue with remaining lookups
        detailedPipeline.push(
            // Lookup sender address
            {
                $lookup: {
                    from: 'addresses',
                    let: { fromAddressId: '$fromAddress' },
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
            // Lookup shipping rates
            {
                $lookup: {
                    from: 'shippingrates',
                    let: { orderId: '$_id' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$orderId', '$$orderId'] }
                            }
                        },
                        {
                            $project: {
                                _id: 0,
                                selectedRate: {
                                    $let: {
                                        vars: {
                                            selectedRate: '$selectedRate',
                                            rateDetails: {
                                                $arrayElemAt: [
                                                    {
                                                        $filter: {
                                                            input: { $concatArrays: ['$rates.easypost', '$rates.shippo'] },
                                                            as: 'rate',
                                                            cond: { $eq: ['$$rate.id', '$selectedRate.rateId'] }
                                                        }
                                                    },
                                                    0
                                                ]
                                            }
                                        },
                                        in: {
                                            service: '$$selectedRate.service',
                                            rateId: '$$selectedRate.rateId',
                                            rate: '$$rateDetails'
                                        }
                                    }
                                }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'shippingRate'
                }
            },
            // Lookup rates for estimated days
            {
                $lookup: {
                    from: 'rates',
                    let: {
                        serviceName: {
                            $ifNull: [
                                { $arrayElemAt: ['$shippingRate.selectedRate.service', 0] },
                                '$serviceName'
                            ]
                        }
                    },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$service', '$$serviceName'] }
                            }
                        },
                        {
                            $project: {
                                _id: 0,
                                estimatedDays: { $arrayElemAt: ['$rateDetails.estimatedDays', 0] }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'rateInfo'
                }
            },
            // Lookup admin orders
            {
                $lookup: {
                    from: 'adminorders',
                    let: { orderId: '$_id' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$orderId', '$$orderId'] }
                            }
                        },
                        { $limit: 1 }
                    ],
                    as: 'adminOrder'
                }
            }
        );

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
                            name: '$receiverDetails.serviceData.name',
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
                    id: '$senderDetails._id',
                    userName: '$senderDetails.userName',
                    email: '$senderDetails.email',
                    phoneNumber: '$senderDetails.phoneNumber',
                    address: {
                        $cond: {
                            if: { $ne: [{ $type: '$senderAddress' }, 'missing'] },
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
                    }
                },
                orderDetails: {
                    orderId: '$_id',
                    serviceName: '$serviceName',
                    orderDate: '$orderDate',
                    price: '$price',
                    shipmentStatus: '$shipmentStatus',
                    orderType: {
                        $ifNull: [
                            {
                                $cond: {
                                    if: { $ne: [{ $type: '$adminOrder' }, 'missing'] },
                                    then: { $arrayElemAt: ['$adminOrder.orderType', 0] },
                                    else: ''
                                }
                            },
                            ''
                        ]
                    },
                    pickupStatus: '$pickupStatus',
                    trackingNumber: '$trackingNumber',
                    shipments: '$shipments',
                    packageDimension: '$packageDimension',
                    total: '$total',
                    discrepancyStatus: '$discrepancyStatus',
                    discrepancyCharge: '$discrepancyCharge',
                    billableWeight: '$billableWeight',
                    labelUrl: '$labelUrl',
                    shippingRate: {
                        selectedRate: {
                            $cond: {
                                if: { $ne: [{ $type: '$shippingRate' }, 'missing'] },
                                then: {
                                    $let: {
                                        vars: {
                                            selectedRate: { $arrayElemAt: ['$shippingRate.selectedRate', 0] },
                                            estimatedDays: {
                                                $cond: {
                                                    if: { $ne: [{ $size: '$rateInfo' }, 0] },
                                                    then: { $arrayElemAt: ['$rateInfo.estimatedDays', 0] },
                                                    else: null
                                                }
                                            }
                                        },
                                        in: {
                                            service: '$$selectedRate.service',
                                            rateId: '$$selectedRate.rateId',
                                            rate: '$$selectedRate.rate',
                                            estimatedDays: '$$estimatedDays'
                                        }
                                    }
                                },
                                else: null
                            }
                        }
                    },
                    isSignature: '$isSignature',
                    note: '$note'
                },
                adminPickupAddress: {
                    id: '$adminUser._id',
                    userName: '$adminUser.userName',
                    email: '$adminUser.email',
                    phoneNumber: '$adminUser.phoneNumber',
                    address: {
                        $cond: {
                            if: { $ne: [{ $size: '$adminAddress' }, 0] },
                            then: {
                                id: { $arrayElemAt: ['$adminAddress._id', 0] },
                                serviceId: { $arrayElemAt: ['$adminAddress.serviceId', 0] },
                                name: { $arrayElemAt: ['$adminAddress.serviceData.name', 0] },
                                street1: { $arrayElemAt: ['$adminAddress.serviceData.street1', 0] },
                                street2: { $arrayElemAt: ['$adminAddress.serviceData.street2', 0] },
                                city: { $arrayElemAt: ['$adminAddress.serviceData.city', 0] },
                                state: { $arrayElemAt: ['$adminAddress.serviceData.state', 0] },
                                zip: { $arrayElemAt: ['$adminAddress.serviceData.zip', 0] },
                                country: { $arrayElemAt: ['$adminAddress.serviceData.country', 0] },
                                phone: { $arrayElemAt: ['$adminAddress.serviceData.phone', 0] },
                                email: { $arrayElemAt: ['$adminAddress.serviceData.email', 0] }
                            },
                            else: null
                        }
                    }
                }
            }
        });

        // Execute the detailed pipeline
        const orders = await Order.aggregate(detailedPipeline).allowDiskUse(true).exec();
        // console.timeEnd('Phase 2: Detailed data fetching');

        // Transform the orders to rename _id to id
        const transformedOrders = orders.map(order => ({
            ...order,
            id: order._id,
            _id: undefined
        }));

        // console.timeEnd('API execution time');

        res.status(200).json({
            success: true,
            message: 'Orders fetched successfully',
            data: {
                orders: transformedOrders,
                pageInfo: orderId ? undefined : {
                    total: totalOrders,
                    currentPage: Number(page),
                    size: Number(limit)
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

// Helper function to escape special characters in regex
function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
