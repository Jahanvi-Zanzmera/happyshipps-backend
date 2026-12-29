import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Order from '../../models/orderModel';
import AdminOrder from '../../models/adminOrderModel';
import { JwtPayload } from 'jsonwebtoken';
import mongoose from 'mongoose';

// Cache structure to store stats per user
interface StatsCache {
    [userId: string]: {
        estimated: {
            totalFreightCharge: number;
            totalOrders: number;
        };
        unestimated: {
            totalFreightCharge: number;
            totalOrders: number;
        };
        lastUpdated: number;
    };
}

// Global cache object
const statsCache: StatsCache = {};

// Cache TTL in milliseconds (5 minutes)
const CACHE_TTL = 5 * 60 * 1000;

// In-flight requests tracking to prevent duplicate calculations
const pendingRequests: { [key: string]: Promise<any> } = {};

/**
 * Calculate estimated and unestimated stats for a specific user
 */
async function calculateUserStats(userId: string): Promise<any> {
    const requestKey = `stats:${userId}`;

    // If there's already a pending request for this user's stats, reuse it
    if (Object.prototype.hasOwnProperty.call(pendingRequests, requestKey)) {
        return pendingRequests[requestKey];
    }

    // Create a new promise for this calculation
    const promise = (async () => {
        try {
            // Get all admin order IDs (estimated orders) - using lean() for better performance
            const adminOrderIds = await AdminOrder.distinct('orderId').lean();
            const adminOrderIdSet = new Set(adminOrderIds.map(id => id.toString()));

            // Get all user's orders with needed fields only
            const userOrders = await Order.find(
                {
                    isDeleted: false,
                    userId: new mongoose.Types.ObjectId(userId)
                },
                {
                    _id: 1,
                    price: 1,
                    discrepancyCharge: 1,
                    signatureCharge: 1
                }
            ).lean();

            // Separate and calculate stats in memory
            const estimated = {
                totalFreightCharge: 0,
                totalOrders: 0
            };

            const unestimated = {
                totalFreightCharge: 0,
                totalOrders: 0
            };

            // Process each order and categorize
            for (const order of userOrders) {
                const isEstimated = adminOrderIdSet.has(order._id.toString());
                const stats = isEstimated ? estimated : unestimated;

                // Calculate total freight charge
                const price = order.price || 0;
                const discrepancyCharge = order.discrepancyCharge || 0;
                const signatureCharge = order.signatureCharge || 0;
                const totalCharge = price + discrepancyCharge + signatureCharge;

                stats.totalFreightCharge += totalCharge;
                stats.totalOrders += 1;
            }

            // Update cache
            statsCache[userId] = {
                estimated,
                unestimated,
                lastUpdated: Date.now()
            };

            return { estimated, unestimated };
        } catch (error) {
            console.error('Error calculating user stats:', error);
            throw error;
        } finally {
            // Remove from pending requests
            delete pendingRequests[requestKey];
        }
    })();

    // Store the promise in pendingRequests
    pendingRequests[requestKey] = promise;

    return promise;
}

export const getEstimatedUnEstimatedStats = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.array() });
    }

    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;
    const { status } = req.query as { status?: string }; // 'estimated' or 'unestimated'

    if (status !== 'estimated' && status !== 'unestimated') {
        return res.status(400).json({
            success: false,
            message: 'Invalid status parameter. Must be "estimated" or "unestimated"'
        });
    }

    try {
        let stats;

        // Check if we have valid cached data
        const cachedData = statsCache[userId];
        const now = Date.now();

        if (cachedData && (now - cachedData.lastUpdated) < CACHE_TTL) {
            // Use cached data
            stats = cachedData[status];
        } else {
            // Calculate fresh data
            const result = await calculateUserStats(userId);
            stats = result[status];
        }

        res.status(200).json({
            success: true,
            message: `${status} orders stats fetched successfully`,
            data: {
                totalFreightCharge: stats.totalFreightCharge,
                totalOrders: stats.totalOrders
            }
        });
    } catch (error) {
        console.error(`Error fetching ${status} orders stats:`, error);
        res.status(500).json({
            success: false,
            message: `Error fetching ${status} orders stats`,
            error: error,
            data: {
                totalFreightCharge: 0,
                totalOrders: 0
            }
        });
    }
};

// Export a function to refresh the cache for testing/maintenance
export const refreshStatsCache = async (userId: string): Promise<void> => {
    try {
        await calculateUserStats(userId);
    } catch (error) {
        console.error(`Failed to refresh stats cache for user ${userId}:`, error);
    }
};
