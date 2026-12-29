import WeightDiscrepancy from "../../models/WeightDiscrepancyModel";
import Order from "../../models/orderModel"; // Make sure to import the Order model
import { Request, Response } from "express";
import mongoose, { PipelineStage } from "mongoose";

// Helper function to adjust end date to include the full day
function adjustEndDate(dateString: string): Date {
    const date = new Date(dateString);
    date.setHours(23, 59, 59, 999);
    return date;
}

export const fetchAllWeightDiscrepancyController = async (req: Request, res: Response) => {
    try {
        const { orderId } = req.params;
        const {
            page = '1',
            limit = '10',
            sort = 'desc',
            orderType = '',
            pickupType = '',
            service = '',
            status,
            startDate,
            endDate,
            searchText = '',
        } = req.query;

        const sortOrder = sort === 'asc' ? 1 : -1;
        const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
        const limitNumber = parseInt(limit as string);

        let matchStage: PipelineStage.Match['$match'] = {
            ...(orderId ? {
                orderId: orderId.startsWith('HS_') ?
                    orderId :
                    mongoose.Types.ObjectId.isValid(orderId) ?
                        new mongoose.Types.ObjectId(orderId) :
                        null
            } : {}),
            ...(status && status !== 'all' ? { status } : {}),
            ...(orderType ? { 'orderDetails.shipmentStatus': orderType } : {}),
            ...(pickupType ? { 'orderDetails.pickupStatus': pickupType } : {}),
            ...(service ? { 'orderDetails.serviceName': service } : {}),
            ...(startDate && endDate ? {
                'orderDetails.orderDate': {
                    $gte: new Date(startDate as string),
                    $lte: adjustEndDate(endDate as string)
                }
            } : {})
        };

        if (searchText) {
            matchStage['$or'] = [
                {
                    'orderId': {
                        $regex: new RegExp(escapeRegExp(searchText as string), 'i')
                    }
                },
                {
                    'senderDetails.userName': {
                        $regex: new RegExp(escapeRegExp(searchText as string), 'i')
                    }
                },
                {
                    'orderDetails.trackingNumber': {
                        $regex: new RegExp(escapeRegExp(searchText as string), 'i')
                    }
                },
                {
                    'receiverDetails.serviceData.name': {
                        $regex: new RegExp(escapeRegExp(searchText as string), 'i')
                    }
                }
            ];
        }

        const aggregationPipeline: PipelineStage[] = [
            {
                $lookup: {
                    from: 'orders',
                    localField: 'orderId',
                    foreignField: '_id',
                    as: 'orderDetails'
                }
            },
            { $unwind: '$orderDetails' },
            {
                $lookup: {
                    from: 'users',
                    localField: 'orderDetails.userId',
                    foreignField: '_id',
                    as: 'senderDetails'
                }
            },
            { $unwind: '$senderDetails' },
            {
                $lookup: {
                    from: 'addresses',
                    let: { toAddressId: '$orderDetails.toAddress' },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: ['$serviceId', '$$toAddressId'] }
                            }
                        }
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
            { $match: matchStage },
            { $sort: { createdAt: sortOrder } },
            { $skip: skip },
            { $limit: limitNumber },
            {
                $project: {
                    _id: 0,
                    id: '$_id',
                    orderId: 1,
                    status: 1,
                    actualWeight: 1,
                    discrepancy: 1,
                    additionalCharge: 1,
                    expectedWeight: 1,
                    resolutionDate: 1,
                    createdAt: 1,
                    updatedAt: 1,
                    orderDetails: {
                        serviceName: '$orderDetails.serviceName',
                        orderDate: '$orderDetails.orderDate',
                        shipmentStatus: '$orderDetails.shipmentStatus',
                        pickupStatus: '$orderDetails.pickupStatus',
                        trackingNumber: '$orderDetails.trackingNumber',
                        shipments: '$orderDetails.shipments',
                        packageDimension: '$orderDetails.packageDimension',
                        total: '$orderDetails.total',
                        discrepancyStatus: '$orderDetails.discrepancyStatus',
                        discrepancyCharge: '$orderDetails.discrepancyCharge',
                        billableWeight: '$orderDetails.billableWeight',
                    },
                    senderDetails: {
                        id: '$senderDetails._id',
                        userName: '$senderDetails.userName',
                        email: '$senderDetails.email',
                        phoneNumber: '$senderDetails.phoneNumber'
                    },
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
                    }
                }
            }
        ];

        const [weightDiscrepancies, total] = await Promise.all([
            WeightDiscrepancy.aggregate(aggregationPipeline),
            WeightDiscrepancy.aggregate([
                { $lookup: { from: 'orders', localField: 'orderId', foreignField: '_id', as: 'orderDetails' } },
                { $unwind: '$orderDetails' },
                { $lookup: { from: 'users', localField: 'orderDetails.userId', foreignField: '_id', as: 'senderDetails' } },
                { $unwind: '$senderDetails' },
                {
                    $lookup: {
                        from: 'addresses',
                        let: { toAddressId: '$orderDetails.toAddress' },
                        pipeline: [
                            {
                                $match: {
                                    $expr: { $eq: ['$serviceId', '$$toAddressId'] }
                                }
                            }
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
                { $match: matchStage },
                { $count: 'total' }
            ]).then(result => result[0]?.total || 0)
        ]);

        res.status(200).json({
            success: true,
            message: "Weight discrepancies fetched successfully",
            data: {
                discrepancies: weightDiscrepancies,
                pageInfo: {
                    total,
                    currentPage: parseInt(page as string),
                    size: limitNumber,
                }
            },
        });
    } catch (error) {
        console.error('Error fetching weight discrepancies:', error);
        res.status(500).json({
            success: false,
            message: "Error fetching weight discrepancies",
            data: {
                discrepancies: [],
                pageInfo: {
                    total: 0,
                    currentPage: 0,
                    size: 0,
                }
            },
            error: error instanceof Error ? error.message : String(error),
        });
    }
}

function escapeRegExp(string: string): string {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
