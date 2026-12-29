import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';
import { validationResult } from 'express-validator';
import Order from '../../models/orderModel';

export const updateShipmentStatus = async (req: Request, res: Response) => {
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

    try {
        const { orderIds, status } = req.body;
        console.log('status ==', status)

        if (!Array.isArray(orderIds) || orderIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please provide valid order IDs in array format',
                data: []
            });
        }

        if (!status) {
            return res.status(400).json({
                success: false,
                message: 'Please provide a valid shipment status',
                data: []
            });
        }

        // First, find orders with the specified orderIds
        const eligibleOrders = await AdminOrder.find({
            orderId: { $in: orderIds }
        });

        if (eligibleOrders.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No orders found with the provided order IDs',
                data: []
            });
        }

        const eligibleOrderIds = eligibleOrders.map(order => order.orderId);
        const notFoundOrderIds = orderIds.filter(id => !eligibleOrderIds.includes(id));

        const SYNC_STATUS_WITH_ORDER = ['IN_TRANSIT', 'DELIVERED', 'NOT_DELIVERED', 'CANCELLED'];

        // If status is DELETE, remove orders instead of updating status
        if (status === 'DELETE') {
            const adminDeleteResult = await AdminOrder.deleteMany({
                orderId: { $in: eligibleOrderIds }
            });

            const orderDeleteResult = await Order.deleteMany({
                _id: { $in: eligibleOrderIds }
            });

            return res.status(200).json({
                success: true,
                message: 'Successfully deleted orders',
                data: {
                    adminOrdersDeleted: adminDeleteResult.deletedCount || 0,
                    ordersDeleted: orderDeleteResult.deletedCount || 0,
                    totalOrdersRequested: orderIds.length,
                    eligibleOrdersDeleted: eligibleOrderIds.length,
                    notFoundOrders: notFoundOrderIds
                }
            });
        }

        // Update AdminOrder status
        const updateResult = await AdminOrder.updateMany(
            { orderId: { $in: eligibleOrderIds } },
            { $set: { shipmentStatus: status } }
        );

        // If status is one of special cases, update Order model too
        if (SYNC_STATUS_WITH_ORDER.includes(status)) {
            await Order.updateMany(
                { _id: { $in: eligibleOrderIds } },
                { $set: { shipmentStatus: status } }
            );
        }

        // Fetch the updated order details, excluding _id
        const updatedOrders = await AdminOrder.find(
            { orderId: { $in: eligibleOrderIds } },
            { _id: 0 }
        );

        res.status(200).json({
            success: true,
            message: `Successfully updated shipment status to ${status}`,
            data: {
                updatedCount: updateResult.modifiedCount,
                totalOrdersRequested: orderIds.length,
                eligibleOrdersUpdated: eligibleOrderIds.length,
                notFoundOrders: notFoundOrderIds,
                updatedOrders: updatedOrders
            },
        });
    } catch (error) {
        console.error('Error updating shipment status:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while updating shipment status',
            error: error instanceof Error ? error.message : 'Unknown error',
            data: []
        });
    }
};