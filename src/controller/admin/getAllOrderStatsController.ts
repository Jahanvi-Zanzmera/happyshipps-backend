import { Request, Response } from 'express';
import Order from '../../models/orderModel';
import AdminOrder from '../../models/adminOrderModel';

// Enhanced caching with longer TTL and precise typing
interface StatsData {
    totalOrders: number;
    pendingOrders: number;
    approvedOrders: number;
}

// Improved cache with longer TTL (5 minutes instead of 1)
const statsCache = {
    data: null as StatsData | null,
    timestamp: 0,
    TTL: 5 * 60 * 1000, // 5 minutes cache TTL (increased from 1 minute)
    isValid() {
        return this.data !== null && (Date.now() - this.timestamp < this.TTL);
    }
};

// Global variable to track if we're currently computing stats
// This prevents multiple simultaneous calculations
let isComputingStats = false;
let computePromise: Promise<StatsData> | null = null;

// Highly optimized compute function that runs separately from request handling
async function computeStats(): Promise<StatsData> {
    // If we're already computing, return the existing promise
    if (isComputingStats && computePromise) {
        return computePromise;
    }

    // Set flag and create new promise
    isComputingStats = true;
    computePromise = (async () => {
        try {
            // console.time('Stats computation');

            // OPTIMIZATION 1: Just count directly with no distinct (faster)
            const approvedCount = await AdminOrder.countDocuments({
                shipmentStatus: { $ne: 'PENDING' }
            });

            // OPTIMIZATION 2: Get a rough count of admin orders
            // This is much faster than getting all order IDs
            const adminOrderCount = await AdminOrder.estimatedDocumentCount();

            // OPTIMIZATION 3: Only get the list if we have a manageable number
            // Otherwise, use a different approach
            let pendingCount;

            if (adminOrderCount < 5000) {
                // Fast path for smaller datasets
                const adminOrderIds = await AdminOrder.distinct('orderId');

                pendingCount = await Order.countDocuments({
                    shipmentStatus: { $in: ['READY_TO_PICKUP', 'MANIFEST'] },
                    _id: { $nin: adminOrderIds }
                });
            } else {
                // For very large datasets, use a different approach
                // Count eligible orders and subtract those already in admin
                const eligibleCount = await Order.countDocuments({
                    shipmentStatus: { $in: ['READY_TO_PICKUP', 'MANIFEST'] }
                });

                const alreadyInAdminCount = await Order.countDocuments({
                    shipmentStatus: { $in: ['READY_TO_PICKUP', 'MANIFEST'] },
                    _id: { $in: await AdminOrder.distinct('orderId') }
                });

                pendingCount = eligibleCount - alreadyInAdminCount;
            }

            // console.timeEnd('Stats computation');

            // Build result
            const result: StatsData = {
                totalOrders: pendingCount + approvedCount,
                pendingOrders: pendingCount,
                approvedOrders: approvedCount,
            };

            // Update cache
            statsCache.data = result;
            statsCache.timestamp = Date.now();

            return result;
        } finally {
            // Reset computation flag
            isComputingStats = false;
            computePromise = null;
        }
    })();

    return computePromise;
}

// Initialize cache when module loads - this prepares data for the first request
computeStats().catch(err => console.error('Error preloading stats cache:', err));

export const getAllOrderStatsController = async (req: Request, res: Response) => {
    // console.time('Stats API response time');

    try {
        // Check if we have valid cached data
        if (statsCache.isValid()) {
            // console.log('Using cached stats data');
            // console.timeEnd('Stats API response time');
            return res.status(200).json({
                success: true,
                message: 'Order statistics fetched successfully (cached)',
                data: statsCache.data
            });
        }

        // Get fresh data
        const stats = await computeStats();

        // console.timeEnd('Stats API response time');
        return res.status(200).json({
            success: true,
            message: 'Order statistics fetched successfully',
            data: stats
        });
    } catch (error) {
        console.error('Error fetching order statistics:', error);
        // console.timeEnd('Stats API response time');
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: null
        });
    }
};

// Background refresh function - can be called periodically
export async function refreshStatsCache() {
    try {
        await computeStats();
        console.log('Stats cache refreshed successfully');
        return true;
    } catch (error) {
        console.error('Error refreshing stats cache:', error);
        return false;
    }
}
