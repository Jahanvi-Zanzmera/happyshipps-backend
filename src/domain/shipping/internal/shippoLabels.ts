import * as shippo from '../../../integrations/shippo';
import type { Address } from '../../../models/addressModel';
import type { CarrierOrderData } from '../../../models/adminOrderModel';
import type { Order } from '../../../models/orderModel';
import type { ProviderAddress } from '../../../types/address';
import { badRequest } from '../../../utils/appError';
import { formatShipmentTitle } from './shipmentTitle';
import {
  DECLARED_VALUE,
  LABEL_PARCEL,
  RETURN_ADDRESS,
  SHIPPO_CARRIER_ACCOUNT,
  SHIPPO_PARCEL,
  SHIPPO_REFERENCE_LENGTH,
  SHIPPO_SERVICE_LEVEL,
  SHIPPO_SHIPPING_METHOD,
  WAREHOUSE_ADDRESS,
} from './shippingProfile';

const REQUIRED_FIELDS = ['name', 'street1', 'city', 'state', 'zip'] as const;

const readRecipient = ({ serviceData }: Address): ProviderAddress => {
  if (!serviceData || REQUIRED_FIELDS.some((field) => !serviceData[field])) {
    throw badRequest('Invalid address data: missing required fields');
  }
  return serviceData;
};

const createOrder = (
  order: Order,
  recipient: Record<string, unknown>,
  title: string,
  metadata: string,
): Promise<shippo.ShippoOrder> =>
  shippo.createOrder({
    from_address: WAREHOUSE_ADDRESS,
    to_address: recipient,
    address_return: RETURN_ADDRESS,
    parcels: [SHIPPO_PARCEL],
    line_items: [
      {
        title,
        quantity: order.shipments.quantity || 1,
        ...DECLARED_VALUE,
        ...SHIPPO_PARCEL,
        weight_unit: 'oz',
        sku: order.shipments.category || 'General',
        metadata,
      },
    ],
    ...(order.isSignature && { extra: { signature_confirmation: true } }),
    placed_at: new Date().toISOString(),
    shipping_cost_currency: 'USD',
    shipping_method: SHIPPO_SHIPPING_METHOD,
    ...DECLARED_VALUE,
    weight: SHIPPO_PARCEL.weight,
    weight_unit: 'oz',
    metadata,
  });

interface LabelRequest {
  carrierOrderId: string;
  order: Order;
  recipient: Record<string, unknown>;
  customerName: string;
  title: string;
  metadata: string;
}

const buyLabel = ({
  carrierOrderId,
  order,
  recipient,
  customerName,
  title,
  metadata,
}: LabelRequest): Promise<shippo.ShippoTransaction> => {
  const signature = order.isSignature ? { signature_confirmation: true } : {};
  const references = { reference_1: customerName, reference_2: title.slice(0, SHIPPO_REFERENCE_LENGTH) };
  return shippo.createTransaction({
    shipment: {
      address_from: WAREHOUSE_ADDRESS,
      address_to: recipient,
      address_return: RETURN_ADDRESS,
      parcels: [{ ...SHIPPO_PARCEL, metadata }],
      extra: { ...references, ...signature },
      metadata,
    },
    carrier_account: SHIPPO_CARRIER_ACCOUNT,
    servicelevel_token: SHIPPO_SERVICE_LEVEL,
    order: carrierOrderId,
    ...signature,
    ...references,
    metadata,
  });
};

const describeParcel = (order: shippo.ShippoOrder, transaction: shippo.ShippoTransaction): Record<string, unknown> => {
  const parcel = order.parcels?.[0];
  return {
    ...(transaction.parcel && { id: transaction.parcel }),
    ...(parcel && {
      length: parcel.length,
      width: parcel.width,
      height: parcel.height,
      description: order.line_items?.[0]?.title || 'General Shipment',
    }),
    weight: parcel?.weight || order.weight || LABEL_PARCEL.weight,
  };
};

type CarrierShipment = CarrierOrderData['shipments'][number];

const toSelectedRate = ({ rate }: shippo.ShippoTransaction): CarrierShipment['selectedRate'] => ({
  id: rate?.object_id ?? '',
  provider: rate?.provider ?? null,
  service: rate?.servicelevel_name ?? null,
  rate: rate?.amount ?? null,
  currency: rate?.currency ?? null,
  estimatedDays: null,
});

const toTracker = (transaction: shippo.ShippoTransaction): CarrierShipment['tracker'] => ({
  id: transaction.object_id,
  trackingCode: transaction.tracking_url_provider ? transaction.tracking_number : undefined,
  status: transaction.tracking_status ?? '',
  statusDetail: transaction.tracking_status_details ?? '',
  estimatedDeliveryDate: transaction.eta,
  publicUrl: transaction.tracking_url_provider,
});

const toOrderData = (order: shippo.ShippoOrder, transaction: shippo.ShippoTransaction): CarrierOrderData => {
  return {
    orderId: order.object_id,
    status: transaction.status ?? 'unknown',
    createdAt: order.placed_at,
    updatedAt: transaction.object_updated,
    shipments: [
      {
        shipmentId: order.line_items?.[0]?.object_id ?? transaction.object_id,
        trackingCode: transaction.tracking_number ?? '',
        status: transaction.tracking_status ?? 'unknown',
        parcel: describeParcel(order, transaction),
        postageLabel: transaction.label_url ? { id: transaction.object_id, labelUrl: transaction.label_url } : {},
        selectedRate: toSelectedRate(transaction),
        tracker: toTracker(transaction),
      },
    ],
  };
};

/** Creates the order with Shippo and buys its label. This spends money. */
export const buyShippoLabel = async (
  order: Order,
  toAddress: Address,
  customerName: string,
): Promise<CarrierOrderData> => {
  if (!order.shipments?.category && !order.shipments?.items?.length) {
    throw badRequest('Invalid shipment data: items and category are required');
  }
  const { name, street1, street2 = '', city, state, zip, country, phone, email } = readRecipient(toAddress);
  const recipient = { name, street1, street2: street2 || '', city, state, zip, country, phone, email };
  const title = formatShipmentTitle(order.shipments);
  const metadata = `${customerName} - ${title}`;

  const carrierOrder = await createOrder(order, recipient, title, metadata);
  const transaction = await buyLabel({
    carrierOrderId: carrierOrder.object_id,
    order,
    recipient,
    customerName,
    title,
    metadata,
  });
  return toOrderData(carrierOrder, transaction);
};
