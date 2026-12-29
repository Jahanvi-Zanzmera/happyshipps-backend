import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';

export const easypostWebhookController = async (req: Request, res: Response) => {
    const event = req.body;
    const shipmentId = event.result.shipment_id;
    if (event.description === 'tracker.created' || event.description === 'tracker.updated') {
        try {
            const adminOrder = await AdminOrder.findOne({ 'orderData.shipments.shipmentId': shipmentId });
            if (!adminOrder) {
                return res.status(404).json({ success: false, message: 'Order not found' });
            }

            const mappedStatus = mapEasyPostStatusToSystemStatus(event.result.status);
            adminOrder.shipmentStatus = mappedStatus;

            // Store the event in the orderData.events array
            if (!adminOrder.orderData.events) {
                adminOrder.orderData.events = [];
            }
            adminOrder.orderData.events.push(event);

            await adminOrder.save();
            console.log('Shipping status updated and event stored successfully for:', adminOrder._id);
        } catch (error) {
            console.error('Error updating order shipment status:', error);
            return res.status(500).json({ success: false });
        }
    }

    res.status(200).send('Webhook received');
};

// Add this function outside of the main controller function
function mapEasyPostStatusToSystemStatus(easyPostStatus: string): string {
    switch (easyPostStatus.toLowerCase()) {
        case 'pre_transit':
            return 'PRE_TRANSIT';
        case 'in_transit':
            return 'IN_TRANSIT';
        case 'out_for_delivery':
            return 'OUT_OF_DELIVERY';
        case 'delivered':
            return 'DELIVERED';
        case 'return_to_sender':
            return 'RETURNED';
        case 'failure':
        case 'cancelled':
            return 'NOT_DELIVERED';
        default:
            return 'PENDING'; // Default status for unknown EasyPost statuses
    }
}
