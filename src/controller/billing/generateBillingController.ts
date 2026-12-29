import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';
import User, { IUser } from '../../models/userModel';
import BillingModel from '../../models/billingModels';
import { validationResult } from 'express-validator';
import mongoose from 'mongoose';
import cron from 'node-cron';
import Order from '../../models/orderModel';

// Format date as YYYY-MM-DD only (removing time component)
function formatDateOnly(date: Date): string {
    return date.toISOString().split('T')[0];
}

function generateBillId(): string {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_BILL_${randomDigits}`;
}

async function getExistingBillForMonth(userId: mongoose.Types.ObjectId, date: Date) {
    // Normalize date to remove time component
    const normalizedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const firstDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth(), 1);
    const lastDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 0);

    return await BillingModel.findOne({
        userId,
        'billingPeriod.from': firstDayOfMonth,
        'billingPeriod.to': lastDayOfMonth
    });
}

async function generateBillForUser(userId: mongoose.Types.ObjectId, billGenerationDate?: Date) {
    const now = billGenerationDate || new Date();

    // Log the actual date being used
    // console.log(`generateBillForUser called with date: ${now.toISOString()}`);

    // Normalize date to remove time component
    const normalizedDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const firstDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth(), 1);
    const lastDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 0);

    // console.log(`Billing period: ${firstDayOfMonth.toISOString()} to ${lastDayOfMonth.toISOString()}`);

    // Check for existing bill
    const existingBill = await getExistingBillForMonth(userId, normalizedDate) as any;

    if (existingBill) {
        // console.log(`Existing bill found for user ${userId} in month ${formatDateOnly(firstDayOfMonth)} to ${formatDateOnly(lastDayOfMonth)}`);
        // console.log(`Bill ID: ${existingBill._id}, status: ${existingBill.status}, total: ${existingBill.totalAmount}`);
    }

    // Count orders before running aggregation to verify
    const orderCount = await AdminOrder.countDocuments({
        userId: userId,
        invoiced: false,
        createdAt: {
            $gte: firstDayOfMonth,
            $lte: lastDayOfMonth
        }
    });

    // console.log(`Found ${orderCount} uninvoiced orders for user ${userId} in billing period`);

    if (orderCount === 0) {
        // console.log(`No uninvoiced orders found for user ${userId} in billing period, skipping`);
        return null;
    }

    // Modified aggregation to include orders with or without shipping rates
    const result = await AdminOrder.aggregate([
        {
            $match: {
                userId: userId,
                invoiced: false,  // Only get uninvoiced orders
                createdAt: {
                    $gte: firstDayOfMonth,
                    $lte: lastDayOfMonth
                }
            }
        },
        {
            $lookup: {
                from: 'orders',
                localField: 'orderId',
                foreignField: '_id',
                as: 'order'
            }
        },
        { $unwind: '$order' },
        {
            // Optional lookup for shipping rates
            $lookup: {
                from: 'shippingrates',
                localField: 'orderId',
                foreignField: 'orderId',
                as: 'shippingRate'
            }
        },
        // No unwind or match to filter out missing shipping rates
        {
            $project: {
                orderId: '$orderId',
                price: '$order.price',
                discrepancyCharge: { $ifNull: ['$order.discrepancyCharge', 0] },
                signatureCharge: { $ifNull: ['$order.signatureCharge', 0] },
                // Only use shipping rate details if they exist
                selectedRate: {
                    $cond: [
                        { $gt: [{ $size: '$shippingRate' }, 0] },
                        { $arrayElemAt: ['$shippingRate.selectedRate', 0] },
                        null
                    ]
                },
                rates: {
                    $cond: [
                        { $gt: [{ $size: '$shippingRate' }, 0] },
                        { $arrayElemAt: ['$shippingRate.rates', 0] },
                        null
                    ]
                },
                hasShippingRate: { $gt: [{ $size: '$shippingRate' }, 0] }
            }
        },
        {
            $addFields: {
                // Only add shipping details if shipping rate exists
                selectedRateDetails: {
                    $cond: [
                        '$hasShippingRate',
                        {
                            $let: {
                                vars: {
                                    rateProvider: {
                                        $cond: [
                                            { $ne: ['$selectedRate', null] },
                                            { $toLower: '$selectedRate.service' },
                                            null
                                        ]
                                    }
                                },
                                in: {
                                    $cond: [
                                        {
                                            $and: [
                                                { $ne: ['$selectedRate', null] },
                                                { $ne: ['$rates', null] }
                                            ]
                                        },
                                        {
                                            $reduce: {
                                                input: { $objectToArray: '$rates' },
                                                initialValue: null,
                                                in: {
                                                    $cond: [
                                                        { $eq: ['$$this.k', '$$rateProvider'] },
                                                        {
                                                            $arrayElemAt: [
                                                                {
                                                                    $filter: {
                                                                        input: '$$this.v',
                                                                        cond: { $eq: ['$$this.id', '$selectedRate.rateId'] }
                                                                    }
                                                                },
                                                                0
                                                            ]
                                                        },
                                                        '$$value'
                                                    ]
                                                }
                                            }
                                        },
                                        null
                                    ]
                                }
                            }
                        },
                        null
                    ]
                }
            }
        },
        {
            $group: {
                _id: {
                    // Group by service/carrier if shipping rate exists, otherwise group as "standard"
                    serviceName: {
                        $cond: [
                            { $ne: ['$selectedRateDetails', null] },
                            '$selectedRateDetails.service',
                            'Standard'
                        ]
                    },
                    carrier: {
                        $cond: [
                            { $ne: ['$selectedRateDetails', null] },
                            '$selectedRateDetails.provider',
                            'Default'
                        ]
                    }
                },
                totalAmount: { $sum: '$price' },
                totalFreightCharge: {
                    $sum: { $add: ['$discrepancyCharge', '$signatureCharge'] }
                },
                count: { $sum: 1 },
            }
        },
        {
            $group: {
                _id: null,
                services: {
                    $push: {
                        serviceName: '$_id.serviceName',
                        carrier: '$_id.carrier',
                        totalAmount: '$totalAmount',
                        totalFreightCharge: '$totalFreightCharge',
                        count: '$count',
                    }
                },
                total: { $sum: '$totalAmount' },
                totalFreightCharge: { $sum: '$totalFreightCharge' }
            }
        },
        {
            $project: {
                _id: 0,
                services: 1,
                total: 1,
                totalFreightCharge: 1
            }
        }
    ]);

    if (result.length === 0) {
        return null;
    }

    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const { services, total, totalFreightCharge } = result[0];

            // Update orders as invoiced
            const ordersToUpdate = await AdminOrder.find({
                userId: userId,
                invoiced: false,
                createdAt: {
                    $gte: firstDayOfMonth,
                    $lte: lastDayOfMonth
                }
            }, { orderId: 1 });

            const orderIds = ordersToUpdate.map(order => order.orderId);

            if (existingBill) {
                // Update existing bill
                await BillingModel.findByIdAndUpdate(
                    existingBill._id,
                    {
                        $push: {
                            services: { $each: services },
                            orders: { $each: orderIds }
                        },
                        $inc: {
                            totalAmount: total,
                            totalFreightCharge: totalFreightCharge,
                            payableAmount: total + totalFreightCharge,
                            pendingAmount: total + totalFreightCharge,
                        }
                    },
                    { session }
                );
            } else {
                // Create new bill
                const billId = generateBillId();
                const totalPayable = total + totalFreightCharge;
                const newBill = new BillingModel({
                    _id: billId,
                    userId,
                    billingPeriod: {
                        from: firstDayOfMonth,
                        to: lastDayOfMonth,
                    },
                    billingDate: new Date(normalizedDate),
                    dueDate: new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 15, 0, 0, 0, 0),
                    services,
                    orders: orderIds,
                    totalAmount: total,
                    totalFreightCharge: totalFreightCharge,
                    payableAmount: totalPayable,
                    status: 'UNPAID',
                    amountReceived: 0,
                    pendingAmount: totalPayable,
                });
                await newBill.save({ session });
            }

            // Update AdminOrder and Order documents
            await Promise.all([
                AdminOrder.updateMany(
                    { orderId: { $in: orderIds } },
                    { $set: { invoiced: true } },
                    { session }
                ),
                Order.updateMany(
                    { _id: { $in: orderIds } },
                    { $set: { invoiced: true } },
                    { session }
                )
            ]);
        });

        return await getExistingBillForMonth(userId, normalizedDate);
    } catch (error) {
        console.error('Error in bill generation:', error);
        throw error;
    } finally {
        await session.endSession();
    }
}

async function runMonthlyBilling(billGenerationDate?: Date) {
    try {
        const billingDate = billGenerationDate || new Date();
        const normalizedDate = new Date(billingDate.getFullYear(), billingDate.getMonth(), billingDate.getDate());

        // console.log(`Running monthly billing for: ${formatDateOnly(normalizedDate)}`);

        // Find all active, verified, and admin-approved customers
        const customers: any = await User.find({
            role: 'CUSTOMER',
            isActive: true,
            isVerified: true,
            isAdminApproved: true,
            isDeleted: false
        });

        // console.log(`Found ${customers.length} eligible customers for billing`);

        // Get first and last day of billing month
        const firstDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth(), 1);
        const lastDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 0);

        // Check if there are any uninvoiced orders for this month before proceeding
        const totalOrdersForMonth = await AdminOrder.countDocuments({
            invoiced: false,
            createdAt: {
                $gte: firstDayOfMonth,
                $lte: lastDayOfMonth
            }
        });

        // console.log(`Found ${totalOrdersForMonth} total uninvoiced orders for the month of ${formatDateOnly(firstDayOfMonth)} to ${formatDateOnly(lastDayOfMonth)}`);

        const results = {
            success: 0,
            failed: 0,
            skipped: 0,
            details: [] as Array<{ userId: string, status: string, message?: string }>,
            billingPeriod: {
                from: formatDateOnly(firstDayOfMonth),
                to: formatDateOnly(lastDayOfMonth)
            }
        };

        // If no orders for this month at all, return early
        if (totalOrdersForMonth === 0) {
            // console.log(`No uninvoiced orders found for the month of ${formatDateOnly(firstDayOfMonth)} to ${formatDateOnly(lastDayOfMonth)}, skipping billing`);
            return results;
        }

        for (const customer of customers) {
            try {
                // Check how many orders this customer has for the month
                const customerOrderCount = await AdminOrder.countDocuments({
                    userId: customer._id,
                    invoiced: false,
                    createdAt: {
                        $gte: firstDayOfMonth,
                        $lte: lastDayOfMonth
                    }
                });

                if (customerOrderCount === 0) {
                    // console.log(`Customer ${customer._id} has no uninvoiced orders for the billing period, skipping`);
                    results.skipped++;
                    results.details.push({
                        userId: customer._id.toString(),
                        status: 'SKIPPED',
                        message: 'No uninvoiced orders found for this billing period'
                    });
                    continue;
                }

                // console.log(`Customer ${customer._id} has ${customerOrderCount} uninvoiced orders for the billing period`);

                const bill: any = await generateBillForUser(customer._id, normalizedDate);
                if (bill) {
                    results.success++;
                    results.details.push({
                        userId: customer._id.toString(),
                        status: 'SUCCESS',
                        message: `Bill generated: ${bill._id}`
                    });
                } else {
                    results.skipped++;
                    results.details.push({
                        userId: customer._id.toString(),
                        status: 'SKIPPED',
                        message: 'No billable orders found or bill already exists'
                    });
                }
            } catch (error) {
                results.failed++;
                results.details.push({
                    userId: customer._id.toString(),
                    status: 'FAILED',
                    message: error instanceof Error ? error.message : 'Unknown error'
                });
                console.error(`Error generating bill for customer ${customer._id}:`, error);
            }
        }

        // console.log('Monthly billing completed:', results);
        return results;
    } catch (error) {
        console.error('Error in monthly billing:', error);
        throw error;
    }
}

// Helper function to get the first and last day of a month
function getMonthBoundaries(date: Date) {
    // Normalize date to remove time component
    const normalizedDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const firstDay = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth(), 1);
    const lastDay = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 0);
    return { firstDay, lastDay };
}

// Function to generate bills for a specific month and user
async function generateBillForUserAndMonth(userId: mongoose.Types.ObjectId, month: Date) {
    // console.log('Starting bill generation for user:', userId, 'month:', month);

    // Normalize date to remove time component
    const normalizedDate = new Date(month.getFullYear(), month.getMonth(), month.getDate());
    const firstDay = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth(), 1);
    const lastDay = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 0);

    const existingBill = await getExistingBillForMonth(userId, normalizedDate);

    // Using the same aggregation logic as generateBillForUser to ensure consistency
    const result = await AdminOrder.aggregate([
        {
            $match: {
                userId: userId,
                invoiced: false,
                createdAt: {
                    $gte: firstDay,
                    $lte: lastDay
                }
            }
        },
        {
            $lookup: {
                from: 'orders',
                localField: 'orderId',
                foreignField: '_id',
                as: 'order'
            }
        },
        { $unwind: '$order' },
        {
            // Optional lookup for shipping rates
            $lookup: {
                from: 'shippingrates',
                localField: 'orderId',
                foreignField: 'orderId',
                as: 'shippingRate'
            }
        },
        // No unwind or match to filter out missing shipping rates
        {
            $project: {
                orderId: '$orderId',
                price: '$order.price',
                discrepancyCharge: { $ifNull: ['$order.discrepancyCharge', 0] },
                signatureCharge: { $ifNull: ['$order.signatureCharge', 0] },
                // Only use shipping rate details if they exist
                selectedRate: {
                    $cond: [
                        { $gt: [{ $size: '$shippingRate' }, 0] },
                        { $arrayElemAt: ['$shippingRate.selectedRate', 0] },
                        null
                    ]
                },
                rates: {
                    $cond: [
                        { $gt: [{ $size: '$shippingRate' }, 0] },
                        { $arrayElemAt: ['$shippingRate.rates', 0] },
                        null
                    ]
                },
                hasShippingRate: { $gt: [{ $size: '$shippingRate' }, 0] }
            }
        },
        {
            $group: {
                _id: null,
                orderIds: { $push: '$orderId' },
                totalAmount: { $sum: '$price' },
                totalFreightCharge: {
                    $sum: {
                        $add: [
                            { $ifNull: ['$discrepancyCharge', 0] },
                            { $ifNull: ['$signatureCharge', 0] }
                        ]
                    }
                },
                // Added logging for skipped orders
                orders: {
                    $push: {
                        orderId: '$orderId',
                        hasShippingRate: '$hasShippingRate'
                    }
                }
            }
        }
    ]);

    if (!result.length) {
        // console.log('No billable orders found for user:', userId, 'in month:', formatDateOnly(normalizedDate));
        return null;
    }

    const { orderIds, totalAmount, totalFreightCharge, orders } = result[0];

    // Define the type for orders with shipping rate information
    interface OrderWithShippingInfo {
        orderId: mongoose.Types.ObjectId;
        hasShippingRate: boolean;
    }

    // Log information about orders with/without shipping rates
    const ordersWithShippingRate = orders.filter((o: OrderWithShippingInfo) => o.hasShippingRate).length;
    const ordersWithoutShippingRate = orders.filter((o: OrderWithShippingInfo) => !o.hasShippingRate).length;
    // console.log(`Found ${orderIds.length} billable orders: ${ordersWithShippingRate} with shipping rates, ${ordersWithoutShippingRate} without shipping rates`);

    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            if (existingBill) {
                // Update existing bill with new orders and update pendingAmount
                await BillingModel.findByIdAndUpdate(
                    existingBill._id,
                    {
                        $addToSet: { orders: { $each: orderIds } },
                        $inc: {
                            totalAmount: totalAmount,
                            totalFreightCharge: totalFreightCharge,
                            payableAmount: totalAmount + totalFreightCharge,
                            pendingAmount: totalAmount + totalFreightCharge
                        }
                    },
                    { session }
                );
                // console.log(`Updated existing bill ${existingBill._id} with ${orderIds.length} new orders`);
            } else {
                // Create new bill
                const billId = generateBillId();
                const totalPayable = totalAmount + totalFreightCharge;
                const newBill = new BillingModel({
                    _id: billId,
                    userId,
                    billingPeriod: { from: firstDay, to: lastDay },
                    billingDate: new Date(normalizedDate),
                    dueDate: new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 15, 0, 0, 0, 0),
                    orders: orderIds,
                    totalAmount: totalAmount,
                    totalFreightCharge: totalFreightCharge,
                    payableAmount: totalPayable,
                    status: 'UNPAID',
                    amountReceived: 0,
                    pendingAmount: totalPayable
                });
                await newBill.save({ session });
                // console.log(`Created new bill ${billId} with ${orderIds.length} orders`);
            }

            // Mark orders as invoiced
            await AdminOrder.updateMany(
                { orderId: { $in: orderIds } },
                { $set: { invoiced: true } },
                { session }
            );
            // console.log(`Marked ${orderIds.length} orders as invoiced`);
        });

        return await getExistingBillForMonth(userId, normalizedDate);
    } catch (error) {
        console.error('Error in bill generation:', error);
        throw error;
    } finally {
        await session.endSession();
    }
}

// New function to find and generate all pending bills
export async function generatePendingBills() {
    try {
        // console.log('Starting generatePendingBills');

        // Get all orders that haven't been invoiced yet
        const uninvoicedOrders = await AdminOrder.find(
            { invoiced: false },
            { userId: 1, createdAt: 1, _id: 1, orderId: 1 }
        ).sort({ createdAt: 1 });

        // console.log('Found uninvoiced orders:', uninvoicedOrders.length);

        if (uninvoicedOrders.length === 0) {
            // console.log('No uninvoiced orders found');
            return { success: 0, failed: 0, skipped: 0, details: [] };
        }

        // Track all orders by ID for later verification
        const allOrderIds = uninvoicedOrders.map(order => order.orderId.toString());

        // Add logging for grouped orders
        const ordersByUserAndMonth = new Map<string, Map<string, { date: Date, orderIds: string[] }>>();

        uninvoicedOrders.forEach(order => {
            const userId = order.userId.toString();
            const monthKey = `${order.createdAt.getFullYear()}-${order.createdAt.getMonth()}`;

            if (!ordersByUserAndMonth.has(userId)) {
                ordersByUserAndMonth.set(userId, new Map());
            }

            const userMonths = ordersByUserAndMonth.get(userId)!;
            if (!userMonths.has(monthKey)) {
                userMonths.set(monthKey, { date: order.createdAt, orderIds: [] });
            }

            // Add order ID to the array for this user/month
            userMonths.get(monthKey)!.orderIds.push(order.orderId.toString());
        });

        // console.log('Grouped orders by user and month:',
        //     Array.from(ordersByUserAndMonth.entries()).map(([userId, months]) => ({
        //         userId,
        //         months: Array.from(months.entries()).map(([monthKey, data]) => ({
        //             month: monthKey,
        //             orderCount: data.orderIds.length
        //         }))
        //     }))
        // );

        // Generate bills for each user and month
        const results = {
            success: 0,
            failed: 0,
            skipped: 0,
            details: [] as Array<{
                userId: string,
                month: string,
                status: string,
                message?: string,
                processedOrderIds?: string[],
                skippedOrderIds?: string[]
            }>
        };

        // Track which orders were successfully processed
        const processedOrderIds = new Set<string>();

        for (const [userId, months] of ordersByUserAndMonth) {
            for (const [monthKey, data] of months) {
                try {
                    // console.log(`Processing month ${monthKey} for user ${userId} with ${data.orderIds.length} orders`);

                    const bill = await generateBillForUserAndMonth(
                        new mongoose.Types.ObjectId(userId),
                        data.date
                    );

                    if (bill) {
                        // Get the list of orders that were actually processed
                        const includedOrders = bill.orders.map((id: any) => id.toString());

                        // Find which orders were skipped (in the original set but not in the bill)
                        const skippedOrders = data.orderIds.filter(id => !includedOrders.includes(id));

                        // Add processed orders to the set
                        includedOrders.forEach(id => processedOrderIds.add(id));

                        results.success++;
                        results.details.push({
                            userId,
                            month: monthKey,
                            status: 'SUCCESS',
                            message: `Bill generated: ${bill._id}`,
                            processedOrderIds: includedOrders,
                            skippedOrderIds: skippedOrders.length > 0 ? skippedOrders : undefined
                        });

                        if (skippedOrders.length > 0) {
                            // console.log(`Warning: ${skippedOrders.length} orders were not included in the bill for ${userId} in ${monthKey}`);
                        }
                    } else {
                        results.skipped++;
                        results.details.push({
                            userId,
                            month: monthKey,
                            status: 'SKIPPED',
                            message: 'Bill already exists or no billable orders',
                            skippedOrderIds: data.orderIds
                        });
                    }
                } catch (error) {
                    results.failed++;
                    results.details.push({
                        userId,
                        month: monthKey,
                        status: 'FAILED',
                        message: error instanceof Error ? error.message : 'Unknown error',
                        skippedOrderIds: data.orderIds
                    });
                    console.error(`Error generating bill for user ${userId} in month ${monthKey}:`, error);
                }
            }
        }

        // Check for any orders that weren't processed
        const unprocessedOrders = allOrderIds.filter(id => !processedOrderIds.has(id));
        if (unprocessedOrders.length > 0) {
            // console.log(`Warning: ${unprocessedOrders.length} orders were not processed in any bill:`);
            // console.log(unprocessedOrders);
        }

        // console.log('Pending bills generation completed:', {
        //     success: results.success,
        //     failed: results.failed,
        //     skipped: results.skipped,
        //     totalOrders: allOrderIds.length,
        //     processedOrders: processedOrderIds.size,
        //     unprocessedOrders: unprocessedOrders.length
        // });

        return results;
    } catch (error) {
        console.error('Error in generatePendingBills:', error);
        throw error;
    }
}

// Modify the existing cron job to use the new function
export const startMonthlyBillingJob = () => {
    // Run at midnight on the 1st of every month
    cron.schedule('0 0 1 * *', async () => {
        try {
            await generatePendingBills();
        } catch (error) {
            console.error('Error in scheduled billing job:', error);
        }
    });
};

export const generateBillingController = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array(),
            data: []
        });
    }

    try {
        let billGenerationDate: Date | undefined;

        if (req.query.date) {
            // Parse the date string properly, ensuring we're using YYYY-MM-DD format
            const dateStr = req.query.date as string;
            // First check if it's in YYYY-MM-DD format
            if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
                billGenerationDate = new Date(dateStr + 'T00:00:00.000Z');
            } else {
                // Otherwise, try to parse it and normalize
                const parsedDate = new Date(dateStr);
                if (!isNaN(parsedDate.getTime())) {
                    billGenerationDate = new Date(
                        parsedDate.getFullYear(),
                        parsedDate.getMonth(),
                        parsedDate.getDate(),
                        0, 0, 0, 0
                    );
                }
            }
        }

        if (billGenerationDate && isNaN(billGenerationDate.getTime())) {
            return res.status(400).json({
                success: false,
                message: 'Invalid date format',
                data: []
            });
        }

        // If a specific date was provided, check if orders exist for that date
        if (billGenerationDate) {
            // console.log(`Checking for orders on specified date: ${formatDateOnly(billGenerationDate)}`);

            // Normalize date for query
            const normalizedDate = new Date(billGenerationDate.getFullYear(), billGenerationDate.getMonth(), billGenerationDate.getDate());
            const nextDay = new Date(normalizedDate);
            nextDay.setDate(nextDay.getDate() + 1);

            // Find orders created on the specific date (not month)
            const ordersOnSpecificDate = await AdminOrder.countDocuments({
                invoiced: false,
                createdAt: {
                    $gte: normalizedDate,
                    $lt: nextDay
                }
            });

            // console.log(`Found ${ordersOnSpecificDate} uninvoiced orders for the specific date ${formatDateOnly(billGenerationDate)}`);

            // Check for the entire month
            const firstDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth(), 1);
            const lastDayOfMonth = new Date(normalizedDate.getFullYear(), normalizedDate.getMonth() + 1, 0);

            const ordersInMonth = await AdminOrder.countDocuments({
                invoiced: false,
                createdAt: {
                    $gte: firstDayOfMonth,
                    $lte: lastDayOfMonth
                }
            });

            // console.log(`Found ${ordersInMonth} uninvoiced orders for the month of ${firstDayOfMonth.toLocaleString('default', { month: 'long' })} ${firstDayOfMonth.getFullYear()}`);

            if (ordersInMonth === 0) {
                // console.log('No uninvoiced orders found for the specified month');
            }
        }

        // Track retries separately
        const maxRetries = req.query.maxRetries ? parseInt(req.query.maxRetries as string) : 1;
        const retryFailedBills = req.query.retry === 'true';
        const showDebugInfo = req.query.debug === 'true';

        // First run - generate bills normally
        const results = await runMonthlyBilling(billGenerationDate);

        // Keep track of all failed attempts
        const allFailures = [...results.details.filter(d => d.status === 'FAILED')];

        // If retry is enabled and there are failures, try again
        if (retryFailedBills && results.failed > 0 && maxRetries > 0) {
            // console.log(`Retrying ${results.failed} failed bills (max ${maxRetries} attempts)`);

            let retryResults = { ...results };
            let retryAttempt = 0;

            // Keep track of which userIds have failed
            const failedUserIds = new Set(
                results.details
                    .filter(d => d.status === 'FAILED')
                    .map(d => d.userId)
            );

            // Try up to maxRetries times
            while (failedUserIds.size > 0 && retryAttempt < maxRetries) {
                retryAttempt++;
                // console.log(`Retry attempt ${retryAttempt}/${maxRetries} for ${failedUserIds.size} customers`);

                // Process each failed user one by one
                for (const userId of failedUserIds) {
                    try {
                        // console.log(`Retrying bill generation for user ${userId}`);
                        const user = await User.findById(userId);

                        if (!user) {
                            // console.log(`User ${userId} not found, skipping retry`);
                            continue;
                        }

                        const bill = await generateBillForUser(
                            new mongoose.Types.ObjectId(userId),
                            billGenerationDate
                        );

                        if (bill) {
                            // console.log(`Retry successful for user ${userId}`);
                            // Update retry counts
                            retryResults.success++;
                            retryResults.failed--;

                            // Remove from the set of failed userIds
                            failedUserIds.delete(userId);

                            // Update the status in the details array
                            const detailIndex = retryResults.details.findIndex(
                                d => d.userId === userId && d.status === 'FAILED'
                            );

                            if (detailIndex !== -1) {
                                retryResults.details[detailIndex] = {
                                    userId,
                                    status: 'SUCCESS',
                                    message: `Bill generated on retry #${retryAttempt}: ${bill._id}`
                                };
                            }
                        }
                    } catch (error) {
                        console.error(`Retry failed for user ${userId}:`, error);
                        // Keep track of all failures for reporting
                        allFailures.push({
                            userId,
                            status: 'FAILED',
                            message: `Retry #${retryAttempt} failed: ${error instanceof Error ? error.message : String(error)}`
                        });
                    }
                }
            }

            // Update the results with retry information
            results.success = retryResults.success;
            results.failed = retryResults.failed;

            // Add retry information to the response
            results.details = retryResults.details;
        }

        // Prepare response
        const responseData:any = {
            success: true,
            message: 'Billing generation completed successfully',
            data: {
                generationDate: billGenerationDate ? formatDateOnly(billGenerationDate) : formatDateOnly(new Date()),
                usedDate: billGenerationDate ? formatDateOnly(billGenerationDate) : 'current date',
                summary: {
                    totalProcessed: results.success + results.failed + results.skipped,
                    successful: results.success,
                    failed: results.failed,
                    skipped: results.skipped,
                    retryAttempts: retryFailedBills ? maxRetries : 0
                },
                details: results.details,
                failures: allFailures.length > 0 ? allFailures : undefined
            }
        };

        // Add debug info if requested
        if (showDebugInfo && billGenerationDate) {
            // Generate debugging information
            responseData.data.debug = {
                parsedDate: billGenerationDate.toISOString(),
                firstDayOfMonth: new Date(billGenerationDate.getFullYear(), billGenerationDate.getMonth(), 1).toISOString(),
                lastDayOfMonth: new Date(billGenerationDate.getFullYear(), billGenerationDate.getMonth() + 1, 0).toISOString(),
            };
        }

        res.status(200).json(responseData);
    } catch (error) {
        console.error('Error generating bills:', error);
        res.status(500).json({
            success: false,
            message: 'Error generating bills',
            error: error instanceof Error ? error.message : String(error),
            data: []
        });
    }
};

export async function generateBillAfterOrder(userId: mongoose.Types.ObjectId, orderId: any) {
    try {
        // console.log('Starting generateBillAfterOrder');
        // console.log('UserId:', userId);
        // console.log('OrderId:', orderId);

        // Validate order and user
        if (!userId || !orderId) {
            console.error('Missing required parameters: userId or orderId');
            return null;
        }

        // Check if user exists and has proper permissions
        const user = await User.findById(userId);
        if (!user) {
            console.error(`User ${userId} not found`);
            return null;
        }

        if (!user.isActive || !user.isVerified || !user.isAdminApproved || user.isDeleted) {
            console.error(`User ${userId} is not eligible for billing: isActive=${user.isActive}, isVerified=${user.isVerified}, isAdminApproved=${user.isAdminApproved}, isDeleted=${user.isDeleted}`);
            return null;
        }

        const order = await AdminOrder.findOne({ orderId: orderId });
        if (!order) {
            // console.log('Order not found in AdminOrder collection');
            return null;
        }
        // console.log('Found order:', {
        //     createdAt: order.createdAt,
        //     invoiced: order.invoiced,
        //     userId: order.userId
        // });

        // Check if order is already invoiced
        if (order.invoiced) {
            // console.log(`Order ${orderId} is already invoiced, skipping`);
            return null;
        }

        // Check if user ID in order matches requested user ID
        if (!order.userId.equals(userId)) {
            console.error(`Order ${orderId} belongs to user ${order.userId}, not requested user ${userId}`);
            return null;
        }

        // Verify that the main order record exists
        const mainOrder = await Order.findById(orderId);
        if (!mainOrder) {
            console.error(`Main order record not found for order ${orderId}`);
            return null;
        }

        // Normalize the order date
        const orderDate = new Date(order.createdAt.getFullYear(), order.createdAt.getMonth(), order.createdAt.getDate());
        const { firstDay, lastDay } = getMonthBoundaries(orderDate);
        // console.log('Billing period:', { firstDay, lastDay });

        // Check for existing bill
        const existingBill = await getExistingBillForMonth(userId, orderDate);
        // console.log('Existing bill:', existingBill ? existingBill._id : 'None');

        // Use aggregation to get order details
        const result = await AdminOrder.aggregate([
            {
                $match: {
                    userId: userId,
                    invoiced: false,
                    createdAt: {
                        $gte: firstDay,
                        $lte: lastDay
                    }
                }
            },
            {
                $lookup: {
                    from: 'orders',
                    localField: 'orderId',
                    foreignField: '_id',
                    as: 'order'
                }
            },
            { $unwind: '$order' },
            {
                $group: {
                    _id: null,
                    orderIds: { $push: '$orderId' },
                    totalAmount: { $sum: '$order.price' },
                    totalFreightCharge: {
                        $sum: {
                            $add: [
                                { $ifNull: ['$order.discrepancyCharge', 0] },
                                { $ifNull: ['$order.signatureCharge', 0] }
                            ]
                        }
                    }
                }
            }
        ]);
        // console.log('Aggregation result:', result);

        if (!result.length) {
            // console.log('No orders found for billing');
            return null;
        }

        // Verify that our specific order is included in the results
        const includedOrderIds = result[0].orderIds.map((id: any) => id.toString());
        if (!includedOrderIds.includes(orderId.toString())) {
            // console.error(`Order ${orderId} was not included in the billing aggregation results`);
            // console.log('Included orders:', includedOrderIds);
            return null;
        }

        const bill = await generateBillForUserAndMonth(userId, orderDate);
        // console.log('Generated/Updated bill:', bill ? bill._id : 'None');

        if (bill) {
            // Verify the order was actually included in the bill
            const billedOrderIds = bill.orders.map((id: any) => id.toString());
            if (!billedOrderIds.includes(orderId.toString())) {
                console.error(`Order ${orderId} was not included in the final bill ${bill._id}`);
                return null;
            }
        }

        return bill;
    } catch (error) {
        console.error('Error in generateBillAfterOrder:', error);
        throw error;
    }
}
