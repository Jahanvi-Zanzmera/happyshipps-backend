import type { ShipmentStatus } from '../../constants/statuses';
import { isPickupStaff } from '../../constants/roles';
import { AddressModel, type Address } from '../../models/addressModel';
import { AdminOrderModel, type AdminOrder } from '../../models/adminOrderModel';
import { OrderModel, type Order } from '../../models/orderModel';
import type { AuthUser } from '../../types/auth';
import { badRequest, forbidden, notFound } from '../../utils/appError';
import { renameId } from '../../utils/documents';
import { generateOrderId } from '../../utils/ids';
import { runInTransaction } from '../../utils/transaction';
import { DEFAULT_ORDER_PRICE } from '../shipping/internal/shippingProfile';
import { findOrderIdByScan, hasTrackingCode } from './internal/trackingCodes';
import type {
  DeletedOrders,
  ManualMapping,
  ScannedOrder,
  ShipmentStatusUpdate,
  StatusMove,
  WithId,
} from './orders.types';

/** Statuses that customers see on their own order as well. */
const SHARED_STATUSES: readonly ShipmentStatus[] = ['IN_TRANSIT', 'DELIVERED', 'NOT_DELIVERED', 'CANCELLED'];

const listWithoutIds = (orderIds: string[]): Promise<Omit<AdminOrder, '_id'>[]> =>
  AdminOrderModel.find({ orderId: { $in: orderIds } })
    .select('-_id')
    .lean<Omit<AdminOrder, '_id'>[]>();

const moveOrders = async (orderIds: string[], from: ShipmentStatus, to: ShipmentStatus): Promise<StatusMove> => {
  const eligible = await AdminOrderModel.find({ orderId: { $in: orderIds }, shipmentStatus: from })
    .select('orderId')
    .lean();
  if (eligible.length === 0) throw badRequest(`No eligible orders found with ${from} status`);
  const eligibleIds = eligible.map(({ orderId }) => orderId);
  const result = await AdminOrderModel.updateMany(
    { orderId: { $in: eligibleIds }, shipmentStatus: from },
    { $set: { shipmentStatus: to } },
  );
  return {
    updatedCount: result.modifiedCount,
    totalOrdersRequested: orderIds.length,
    eligibleOrdersUpdated: eligibleIds.length,
    updatedOrders: await listWithoutIds(eligibleIds),
  };
};

export const manifestOrders = (orderIds: string[]): Promise<StatusMove> =>
  moveOrders(orderIds, 'ORDER_GENERATED', 'MANIFEST');

export const sendOutbound = (orderIds: string[]): Promise<StatusMove> =>
  moveOrders(orderIds, 'MANIFEST', 'ORDER_OUT_BOUND');

export const returnToManifest = (orderIds: string[]): Promise<StatusMove> =>
  moveOrders(orderIds, 'ORDER_OUT_BOUND', 'MANIFEST');

const splitKnownIds = async (orderIds: string[]): Promise<{ known: string[]; unknown: string[] }> => {
  const known = await AdminOrderModel.distinct('orderId', { orderId: { $in: orderIds } });
  if (known.length === 0) throw notFound('No orders found with the provided order IDs');
  const knownIds = new Set(known);
  return { known, unknown: orderIds.filter((id) => !knownIds.has(id)) };
};

export const setShipmentStatus = async (orderIds: string[], status: ShipmentStatus): Promise<ShipmentStatusUpdate> => {
  const { known, unknown } = await splitKnownIds(orderIds);
  const updatedCount = await runInTransaction(async (session) => {
    const update = { $set: { shipmentStatus: status } };
    const result = await AdminOrderModel.updateMany({ orderId: { $in: known } }, update, { session });
    if (SHARED_STATUSES.includes(status)) await OrderModel.updateMany({ _id: { $in: known } }, update, { session });
    return result.modifiedCount;
  });
  return {
    updatedCount,
    totalOrdersRequested: orderIds.length,
    eligibleOrdersUpdated: known.length,
    notFoundOrders: unknown,
    updatedOrders: await listWithoutIds(known),
  };
};

/** Permanently removes fulfilment orders together with the customer orders behind them. */
export const deleteOrders = async (orderIds: string[]): Promise<DeletedOrders> => {
  const { known, unknown } = await splitKnownIds(orderIds);
  const [adminOrdersDeleted, ordersDeleted] = await runInTransaction(async (session) => {
    const adminOrders = await AdminOrderModel.deleteMany({ orderId: { $in: known } }, { session });
    const orders = await OrderModel.deleteMany({ _id: { $in: known } }, { session });
    return [adminOrders.deletedCount, orders.deletedCount];
  });
  return {
    adminOrdersDeleted,
    ordersDeleted,
    totalOrdersRequested: orderIds.length,
    eligibleOrdersDeleted: known.length,
    notFoundOrders: unknown,
  };
};

/** Moves the order whose carrier label was scanned into the manifest. */
export const manifestByTrackingCode = async (scan: string): Promise<ScannedOrder> => {
  const adminOrderId = await findOrderIdByScan(scan.trim());
  const adminOrder = adminOrderId ? await AdminOrderModel.findById(adminOrderId).lean() : null;
  if (!adminOrder) throw notFound('No matching orders found');
  if (!hasTrackingCode(adminOrder)) throw notFound('No matching orders with valid tracking codes found');
  if (adminOrder.shipmentStatus === 'MANIFEST') throw badRequest('Order is already in MANIFEST status');

  const updated = await AdminOrderModel.findOneAndUpdate(
    { _id: adminOrder._id, shipmentStatus: 'ORDER_GENERATED' },
    { $set: { shipmentStatus: 'MANIFEST' } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) {
    throw badRequest(`Order cannot be updated to MANIFEST. Current status: ${adminOrder.shipmentStatus}`);
  }
  const order = await OrderModel.findById(adminOrder.orderId).select('packageDimension shipments').lean();
  return {
    ...renameId(updated),
    ...(order && { packageDimension: order.packageDimension, shipments: order.shipments }),
  };
};

/** Confirms that a customer's parcel was collected. `ownerId` is the customer the scanner expects. */
export const confirmPickup = async (requester: AuthUser, orderId: string, ownerId: string): Promise<WithId<Order>> => {
  const order = await OrderModel.findById(orderId);
  if (!order) throw notFound('Order not found');
  if (!isPickupStaff(requester.role) && !order.userId.equals(requester.userId)) {
    throw forbidden('Not authorized to access this order');
  }
  if (order.userId.toString() !== ownerId) throw forbidden('Order does not belong to this user');
  if (order.shipmentStatus === 'MANIFEST' && order.pickupStatus === 'PICKUP_DONE') {
    throw badRequest('Parcel is already scanned');
  }
  if (!order.shipmentId) {
    throw badRequest('Shipment not created yet for this order. Please create a shipment first.');
  }
  order.set({ shipmentStatus: 'MANIFEST', pickupStatus: 'PICKUP_DONE' });
  await order.save();
  return renameId(order.toObject());
};

const findStaffPickupAddress = async (staffId: string): Promise<Address> => {
  const address = await AddressModel.findOne({ userId: staffId, addressType: 'PICKUP', isPrimary: true }).lean();
  if (!address) throw notFound('Admin pickup address not found');
  return address;
};

/** Starts fulfilment by hand for orders that get no carrier label from the system. */
export const createManualOrders = async (orderIds: string[], staffId: string): Promise<WithId<AdminOrder>[]> => {
  const address = await findStaffPickupAddress(staffId);
  const orders = await OrderModel.find({ _id: { $in: orderIds } }).lean();
  if (orders.length === 0) throw notFound('No orders found');
  return runInTransaction(async (session) => {
    const created: WithId<AdminOrder>[] = [];
    for (const order of orders) {
      const [adminOrder] = await AdminOrderModel.create(
        [
          {
            _id: await generateOrderId(AdminOrderModel, session),
            userId: order.userId,
            orderId: order._id,
            toAddress: order.toAddress,
            fromAddress: address.serviceId,
            orderCreatorId: staffId,
            price: order.price ?? DEFAULT_ORDER_PRICE,
            shipmentStatus: 'ORDER_GENERATED',
            orderType: 'MANUAL',
            serviceName: order.serviceName || 'EASYPOST',
          },
        ],
        { session },
      );
      created.push(renameId(adminOrder.toObject()));
    }
    return created;
  });
};

/** Price of a mapped order: the carrier's when shipment data is given, otherwise the default. */
const mappedPrice = (orderData: ManualMapping['orderData']): number | null => {
  const shipment = orderData?.shipments?.[0];
  if (!shipment) return DEFAULT_ORDER_PRICE;
  const rate = Number(shipment.selectedRate?.rate);
  return Number.isFinite(rate) && rate !== 0 ? rate : null;
};

/** Attaches labels bought outside the system to customer orders. Either all are mapped or none. */
export const mapManualOrders = async (
  mappings: ManualMapping[],
  staffId: string,
): Promise<WithId<AdminOrder>[]> => {
  const address = await findStaffPickupAddress(staffId);
  return runInTransaction(async (session) => {
    const created: WithId<AdminOrder>[] = [];
    for (const { metadata, orderData, trackingNumber } of mappings) {
      const order = await OrderModel.findById(metadata.orderId).session(session);
      if (!order) throw notFound(`Order with ID ${metadata.orderId} not found`);
      if (trackingNumber) {
        order.trackingNumber = trackingNumber;
        await order.save({ session });
      }
      const [adminOrder] = await AdminOrderModel.create(
        [
          {
            _id: await generateOrderId(AdminOrderModel, session),
            userId: order.userId,
            orderCreatorId: staffId,
            orderId: order._id,
            toAddress: order.toAddress,
            fromAddress: address.serviceId,
            orderType: 'MANUAL',
            shipmentStatus: 'ORDER_GENERATED',
            price: mappedPrice(orderData),
            ...(orderData?.shipments?.length && { serviceName: orderData.serviceName, orderData }),
          },
        ],
        { session },
      );
      created.push(renameId(adminOrder.toObject()));
    }
    return created;
  });
};
