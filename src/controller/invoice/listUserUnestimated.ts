import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import mongoose, { PipelineStage } from 'mongoose';
import Order from '../../models/orderModel';
import AdminOrder from '../../models/adminOrderModel';
import { JwtPayload } from 'jsonwebtoken';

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

export const listAllUsersUnestimated = async (req: Request, res: Response) => {
    // console.time('API execution time');
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.array() });
    }

    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;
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
        const sortOrder = sort === 'desc' ? -1 : 1;
        const pageNumber = Number(page);
        const limitNumber = Number(limit);
        const skip = (pageNumber - 1) * limitNumber;

        // Define initial match stage using indexed fields for optimal performance
        const initialMatchStage: any = {
            isDeleted: false,
            userId: new mongoose.Types.ObjectId(userId)
        };

        // Variables to store results
        let selectedIds: any[] = [];
        let orderIds: any[] = [];
        let totalOrders = 0;

        // Handle specific orderId request - this is a direct lookup
        if (orderId) {
            if (typeof orderId === 'string' && orderId.startsWith('HS_')) {
                initialMatchStage._id = orderId;
            } else if (mongoose.Types.ObjectId.isValid(orderId as string)) {
                initialMatchStage._id = new mongoose.Types.ObjectId(orderId as string);
            } else {
                // console.timeEnd('API execution time');
                return res.status(400).json({
                    success: false,
                    message: 'Invalid order ID format',
                    data: []
                });
            }
        } else {
            // Add other filters to the initial match
            if (orderType) initialMatchStage.shipmentStatus = orderType;
            if (pickupType) initialMatchStage.pickupStatus = pickupType;
            if (service) initialMatchStage.serviceName = service;
            if (status && status !== 'all') initialMatchStage.shipmentStatus = status;
            if (startDate && endDate) {
                initialMatchStage.orderDate = {
                    $gte: new Date(startDate as string),
                    $lte: adjustEndDate(endDate as string)
                };
            }
        }

        // Phase 1: Fast ID selection with minimal processing
        // console.time('Phase 1: ID selection');
        const idSelectionPipeline: PipelineStage[] = [
            { $match: initialMatchStage },
            // Join with AdminOrder to filter for orders that DO NOT exist there (unestimated)
            {
                $lookup: {
                    from: 'adminorders',
                    localField: '_id',
                    foreignField: 'orderId',
                    as: 'adminOrder'
                }
            },
            {
                $match: {
                    'adminOrder': { $eq: [] } // Only include orders that DON'T have corresponding admin orders
                }
            },
            // Apply basic sort using indexed field
            { $sort: { createdAt: sortOrder } },
            // Only retrieve the IDs we need
            { $project: { _id: 1 } }
        ];

        // Apply pagination unless searching by specific ID
        if (!orderId) {
            idSelectionPipeline.push(
                { $skip: skip },
                { $limit: limitNumber }
            );
        }

        // Optimized count pipeline that leverages indexes
        const countPipeline: PipelineStage[] = [
            { $match: initialMatchStage },
            {
                $lookup: {
                    from: 'adminorders',
                    localField: '_id',
                    foreignField: 'orderId',
                    as: 'adminOrder'
                }
            },
            {
                $match: {
                    'adminOrder': { $eq: [] } // Only include orders that DON'T have corresponding admin orders
                }
            },
            { $count: 'total' }
        ];

        // Handle search text before initial ID selection
        if (typeof searchText === 'string' && searchText !== '') {
            const searchRegex = new RegExp(escapeRegExp(searchText), 'i');

            // Apply search filters to initial pipeline stages
            idSelectionPipeline.unshift(
                {
                    $lookup: {
                        from: 'users',
                        localField: 'userId',
                        foreignField: '_id',
                        as: 'senderDetails'
                    }
                },
                {
                    $match: {
                        $or: [
                            { '_id': searchRegex },
                            { 'senderDetails.userName': searchRegex },
                            { 'trackingNumber': searchRegex },
                            { 'consignee': searchRegex }
                        ]
                    }
                }
            );

            // Create a new count pipeline with search filter
            const searchCountPipeline: PipelineStage[] = [
                { $match: initialMatchStage },
                {
                    $lookup: {
                        from: 'adminorders',
                        localField: '_id',
                        foreignField: 'orderId',
                        as: 'adminOrder'
                    }
                },
                {
                    $match: {
                        'adminOrder': { $eq: [] }
                    }
                },
                {
                    $lookup: {
                        from: 'users',
                        localField: 'userId',
                        foreignField: '_id',
                        as: 'senderDetails'
                    }
                },
                {
                    $match: {
                        $or: [
                            { '_id': searchRegex },
                            { 'senderDetails.userName': searchRegex },
                            { 'trackingNumber': searchRegex },
                            { 'consignee': searchRegex }
                        ]
                    }
                },
                { $count: 'total' }
            ];

            // Re-execute ID selection and count pipelines with search filter
            const [filteredIds, updatedTotalResult] = await Promise.all([
                Order.aggregate(idSelectionPipeline)
                    .allowDiskUse(true)
                    .exec(),
                Order.aggregate(searchCountPipeline)
                    .allowDiskUse(true)
                    .exec()
            ]);

            // Update variables with filtered results
            selectedIds = filteredIds;
            const updatedTotal = updatedTotalResult[0]?.total || 0;
            totalOrders = orderId ? 1 : updatedTotal;

            // If no results after filtering, return early
            if (selectedIds.length === 0) {
                // console.timeEnd('API execution time');
                return res.status(200).json({
                    success: true,
                    message: 'No unestimated user orders found',
                    data: {
                        orders: [],
                        pageInfo: {
                            total: totalOrders,
                            currentPage: pageNumber,
                            size: limitNumber
                        }
                    }
                });
            }

            // Update orderIds for detailed pipeline
            orderIds = selectedIds.map(doc => doc._id);
        } else {
            // Execute the ID selection and count pipelines in parallel (no search text)
            const [ids, totalOrdersResult] = await Promise.all([
                Order.aggregate(idSelectionPipeline)
                    .allowDiskUse(true)
                    .exec(),
                Order.aggregate(countPipeline)
                    .allowDiskUse(true)
                    .exec()
            ]);
            // console.timeEnd('Phase 1: ID selection');

            selectedIds = ids;
            totalOrders = orderId ? 1 : (totalOrdersResult[0]?.total || 0);

            // If no results, return early
            if (selectedIds.length === 0) {
                // console.timeEnd('API execution time');
                return res.status(200).json({
                    success: true,
                    message: 'No unestimated user orders found',
                    data: {
                        orders: [],
                        pageInfo: {
                            total: totalOrders,
                            currentPage: pageNumber,
                            size: limitNumber
                        }
                    }
                });
            }

            // Extract the IDs
            orderIds = selectedIds.map(doc => doc._id);
        }

        // Phase 2: Fetch complete data just for the selected IDs
        // console.time('Phase 2: Detailed data fetching');
        const detailedPipeline: PipelineStage[] = [
            // Only fetch data for the selected IDs
            {
                $match: {
                    _id: { $in: orderIds }
                }
            },
            // Re-apply sort to maintain order
            { $sort: { createdAt: sortOrder } },
            // Perform lookups after filtering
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
            {
                $lookup: {
                    from: 'users',
                    localField: 'userId',
                    foreignField: '_id',
                    as: 'senderDetails'
                }
            }
        ];

        // Continue with shipping rate lookup
        detailedPipeline.push({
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
        });

        // Apply the final projection
        detailedPipeline.push({
            $project: {
                _id: 1,
                receiverDetails: {
                    $let: {
                        vars: {
                            receiver: { $arrayElemAt: ['$receiverDetails', 0] }
                        },
                        in: {
                            id: '$$receiver._id',
                            serviceId: '$$receiver.serviceId',
                            name: '$$receiver.serviceData.name',
                            street1: '$$receiver.serviceData.street1',
                            street2: '$$receiver.serviceData.street2',
                            city: '$$receiver.serviceData.city',
                            state: '$$receiver.serviceData.state',
                            zip: '$$receiver.serviceData.zip',
                            country: '$$receiver.serviceData.country',
                            phone: '$$receiver.serviceData.phone',
                            email: '$$receiver.serviceData.email'
                        }
                    }
                },
                senderDetails: {
                    $let: {
                        vars: {
                            sender: { $arrayElemAt: ['$senderDetails', 0] },
                            senderAddr: { $arrayElemAt: ['$senderAddress', 0] }
                        },
                        in: {
                            id: '$$sender._id',
                            userName: '$$sender.userName',
                            email: '$$sender.email',
                            phoneNumber: '$$sender.phoneNumber',
                            address: {
                                id: '$$senderAddr._id',
                                serviceId: '$$senderAddr.serviceId',
                                name: '$$senderAddr.serviceData.name',
                                street1: '$$senderAddr.serviceData.street1',
                                street2: '$$senderAddr.serviceData.street2',
                                city: '$$senderAddr.serviceData.city',
                                state: '$$senderAddr.serviceData.state',
                                zip: '$$senderAddr.serviceData.zip',
                                country: '$$senderAddr.serviceData.country',
                                phone: '$$senderAddr.serviceData.phone',
                                email: '$$senderAddr.serviceData.email'
                            }
                        }
                    }
                },
                orderDetails: {
                    orderId: '$_id',
                    serviceName: '$serviceName',
                    orderDate: '$orderDate',
                    price: '$price',
                    shipmentStatus: '$shipmentStatus',
                    pickupStatus: '$pickupStatus',
                    trackingNumber: '$trackingNumber',
                    shipments: '$shipments',
                    packageDimension: '$packageDimension',
                    total: '$total',
                    discrepancyStatus: '$discrepancyStatus',
                    discrepancyCharge: '$discrepancyCharge',
                    signatureCharge: '$signatureCharge',
                    freightCharge: { $add: ['$price', '$discrepancyCharge', '$signatureCharge'] },
                    billableWeight: '$billableWeight',
                    shippingRate: {
                        selectedRate: {
                            $cond: {
                                if: { $ifNull: ['$shippingRate', false] },
                                then: { $arrayElemAt: ['$shippingRate.selectedRate', 0] },
                                else: null
                            }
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
            message: 'Unestimated user orders fetched successfully',
            data: {
                orders: transformedOrders,
                pageInfo: {
                    total: totalOrders,
                    currentPage: pageNumber,
                    size: limitNumber
                }
            }
        });
    } catch (error) {
        console.error('Error fetching unestimated user orders:', error);
        // console.timeEnd('API execution time');
        res.status(500).json({
            success: false,
            message: 'Error fetching unestimated user orders',
            error: error,
            data: [],
            pageInfo: {
                total: 0,
                currentPage: 0,
                size: 0
            }
        });
    }
};
