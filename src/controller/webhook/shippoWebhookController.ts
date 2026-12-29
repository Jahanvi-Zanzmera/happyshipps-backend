import { Request, Response } from 'express';
import AdminOrder from '../../models/adminOrderModel';

export const shippoWebhookController = async (req: Request, res: Response) => {
    // Send 200 response immediately to acknowledge receipt within 3 seconds
    res.status(200).send('Webhook received');

    try {
        const event = req.body;
        console.log('Webhook received:', {
            event: event.event,
            trackingNumber: event.data?.tracking_number,
            status: event.data?.tracking_status
        });

        if (event.event === 'track_updated') {
            const adminOrder = await AdminOrder.findOne({
                'orderData.shipments.trackingCode': event.data.tracking_number
            });

            if (!adminOrder) {
                console.log('Order not found for tracking:', event.data.tracking_number);
                return;
            }

            const mappedStatus = mapShippoStatusToSystemStatus(event.data.tracking_status);
            adminOrder.shipmentStatus = mappedStatus;

            if (!adminOrder.orderData.events) {
                adminOrder.orderData.events = [];
            }
            adminOrder.orderData.events.push(event);

            await adminOrder.save();
            console.log('Order updated:', adminOrder._id);
        }
    } catch (error) {
        console.error('Error processing webhook:', error);
        // Don't send error response as we already sent 200
    }
};

function mapShippoStatusToSystemStatus(shippoStatus: any): string {
    if (!shippoStatus) {
        return 'PENDING';
    }

    // Handle case where tracking_status is an object with a status property
    const statusValue = typeof shippoStatus === 'object' && shippoStatus.status
        ? shippoStatus.status
        : shippoStatus;

    // Ensure we're working with a string
    const statusString = String(statusValue);

    switch (statusString.toLowerCase()) {
        case 'pre_transit':
            return 'PRE_TRANSIT';
        case 'transit':
            return 'IN_TRANSIT';
        case 'delivered':
            return 'DELIVERED';
        case 'returned':
            return 'RETURNED';
        case 'failure':
            return 'NOT_DELIVERED';
        default:
            return 'PENDING';
    }
}