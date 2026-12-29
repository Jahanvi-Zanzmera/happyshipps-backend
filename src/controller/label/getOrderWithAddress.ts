import User from '../../models/userModel';
import Order, { IOrder } from '../../models/orderModel';
import Address from '../../models/addressModel';
import { ObjectId } from 'mongodb';

interface Order {
    _id: ObjectId;
}

export const getOrdersWithAddresses = async (orderIds: string[], userId: string) => {
    const user = await User.findById(userId).select('userName email phoneNumber');
    if (!user) {
        throw new Error('User not found');
    }

    const orders = await Order.find({ _id: { $in: orderIds }, userId });
    if (orders.length !== orderIds.length) {
        throw new Error('One or more orders not found');
    }

    const addressIds = orders.flatMap(order => [order.toAddress, order.fromAddress]);
    const addresses = await Address.find({ serviceId: { $in: addressIds } });
    const addressMap = new Map(addresses.map((addr: any) => [addr.serviceId, addr]));

    return orders.map((order: IOrder) => {
        const fromAddress = addressMap.get(order.fromAddress);
        const toAddress = addressMap.get(order.toAddress);

        return {
            orderId: (order as Order)._id.toString(),
            shipper: {
                name: user.userName,
                company: fromAddress?.serviceData?.company || '',
                street1: fromAddress?.serviceData?.street1 || '',
                street2: fromAddress?.serviceData?.street2 || '',
                city: fromAddress?.serviceData?.city || '',
                state: fromAddress?.serviceData?.state || '',
                zip: fromAddress?.serviceData?.zip || '',
                country: fromAddress?.serviceData?.country || '',
            },
            consignee: {
                name: toAddress?.serviceData?.name || '',
                street1: toAddress?.serviceData?.street1 || '',
                street2: toAddress?.serviceData?.street2 || '',
                city: toAddress?.serviceData?.city || '',
                state: toAddress?.serviceData?.state || '',
                zip: toAddress?.serviceData?.zip || '',
                country: toAddress?.serviceData?.country || '',
                phone: toAddress?.serviceData?.phone || '',
            },
            shipment: {
                trackingNumber: order.trackingNumber || '',
                weight: `${order.packageDimension?.weight || '0'} G`,
                dimensions: `${order.packageDimension?.length || '0'} x ${order.packageDimension?.width || '0'} x ${order.packageDimension?.height || '0'} cm`,
                serviceName: ['EASYPOST', 'SHIPPO'].includes(order.serviceName) ? 'USPS' : order.serviceName,
                price: order.shipments.price,
                date: new Date().toISOString().split('T')[0], // Add today's date
                declaredValue: order.price, // Add declared value based on order total
            }
        };
    });
};
