import { AddressModel, type Address } from '../../models/addressModel';
import { AdminOrderModel, type CarrierOrderData } from '../../models/adminOrderModel';
import { OrderModel, type Order } from '../../models/orderModel';
import { ShippingRateModel, type QuotedRate } from '../../models/shippingRateModel';
import { UserModel } from '../../models/userModel';
import { AppError, badRequest, notFound } from '../../utils/appError';
import { renameId } from '../../utils/documents';
import { generateOrderId } from '../../utils/ids';
import { runInTransaction } from '../../utils/transaction';
import { buyEasyPostLabel } from './internal/easyPostLabels';
import { buyShippoLabel } from './internal/shippoLabels';
import type { LabelPurchase, PurchasedOrder } from './shipping.types';

interface SelectedRate {
  carrier: string;
  rate: QuotedRate;
}

const findRate = async (orderId: string, rateId: string): Promise<SelectedRate> => {
  const quotes = await ShippingRateModel.find({ orderId }).lean();
  if (quotes.length === 0) throw notFound('Shipping rates not found for this order');
  for (const { rates } of quotes) {
    for (const [source, options] of Object.entries(rates)) {
      const rate = options.find(({ id }) => id === rateId);
      if (rate) return { carrier: source.toUpperCase(), rate };
    }
  }
  throw notFound('Selected rate not found');
};

const buyLabel = (
  { carrier, rate }: SelectedRate,
  order: Order,
  toAddress: Address,
  customerName: string,
): Promise<CarrierOrderData> => {
  if (carrier === 'EASYPOST') return buyEasyPostLabel(order, rate, customerName);
  if (carrier === 'SHIPPO') return buyShippoLabel(order, toAddress, customerName);
  throw badRequest('Unsupported service name');
};

const isPickupOrder = ({ pickupStatus }: Order): boolean =>
  pickupStatus === 'PENDING' || pickupStatus === 'PICKUP_SCHEDULE';

/** Buys a carrier label for a customer's order and records the fulfilment order. */
export const purchaseLabel = async ({ orderId, rateId, staffId }: LabelPurchase): Promise<PurchasedOrder> => {
  const order = await OrderModel.findById(orderId).lean();
  if (!order) throw notFound('Order not found');
  const customer = await UserModel.findById(order.userId).select('userName').lean();
  if (!customer) throw notFound('User not found');
  const selected = await findRate(orderId, rateId);

  const [toAddress, fromAddress] = await Promise.all([
    AddressModel.findOne({ serviceId: order.toAddress ?? '' }).lean(),
    AddressModel.findOne({ userId: staffId, addressType: 'PICKUP', isPrimary: true }).lean(),
  ]);
  if (!toAddress || !fromAddress?.serviceId) throw notFound('One or more addresses not found or invalid');

  // Allocated before buying, so an id problem cannot leave a paid label without a record.
  const adminOrderId = await generateOrderId(AdminOrderModel);
  const orderData = await buyLabel(selected, order, toAddress, customer.userName);
  const [shipment] = orderData.shipments;

  const adminOrder = await runInTransaction(async (session) => {
    const [created] = await AdminOrderModel.create(
      [
        {
          _id: adminOrderId,
          userId: order.userId,
          orderId: order._id,
          toAddress: order.toAddress,
          fromAddress: fromAddress.serviceId,
          serviceName: selected.carrier,
          orderData,
          orderCreatorId: staffId,
          price: Number(selected.rate.rate),
          shipmentStatus: 'ORDER_GENERATED' as const,
          orderType: isPickupOrder(order) ? ('ADVANCED' as const) : ('SYSTEM' as const),
        },
      ],
      { session },
    );
    await OrderModel.updateOne(
      { _id: orderId },
      { $set: { trackingNumber: shipment.trackingCode ?? null } },
      { session },
    );
    return created.toObject();
  }).catch((cause: unknown) => {
    const reference = `carrier order ${orderData.orderId}, order ${orderId}`;
    throw new AppError(500, `The label was bought but could not be saved (${reference}). Do not buy it again.`, { cause });
  });

  return renameId({
    ...adminOrder,
    orderData: { ...orderData, shipments: [{ ...shipment, selectedRate: { ...selected.rate } }] },
  });
};
