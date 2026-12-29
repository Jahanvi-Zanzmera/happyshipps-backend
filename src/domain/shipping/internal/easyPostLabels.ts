import { isAxiosError } from 'axios';
import * as easypost from '../../../integrations/easypost';
import type { CarrierOrderData } from '../../../models/adminOrderModel';
import type { Order } from '../../../models/orderModel';
import type { QuotedRate } from '../../../models/shippingRateModel';
import { AppError } from '../../../utils/appError';
import { formatShipmentTitle } from './shipmentTitle';
import { LABEL_PARCEL, RETURN_ADDRESS, WAREHOUSE_ADDRESS } from './shippingProfile';

const toOrderData = (order: easypost.EasyPostOrder): CarrierOrderData => {
  const shipment = order.shipments[0] ?? {};
  const { tracker } = shipment;
  return {
    orderId: order.id,
    status: shipment.status ?? 'unknown',
    createdAt: order.created_at,
    updatedAt: order.updated_at,
    shipments: [
      {
        shipmentId: shipment.id,
        trackingCode: shipment.tracking_code,
        status: shipment.status,
        parcel: shipment.parcel,
        postageLabel: { id: shipment.postage_label?.id, labelUrl: shipment.postage_label?.label_url },
        selectedRate: shipment.selected_rate ?? {},
        tracker: {
          id: tracker?.id,
          trackingCode: tracker?.tracking_code,
          status: tracker?.status,
          statusDetail: tracker?.status_detail,
          estimatedDeliveryDate: tracker?.est_delivery_date,
          publicUrl: tracker?.public_url,
        },
      },
    ],
  };
};

const buy = async (orderId: string, rate: QuotedRate): Promise<easypost.EasyPostOrder> => {
  try {
    return await easypost.buyOrder(orderId, rate.provider, rate.service);
  } catch (error) {
    if (isAxiosError(error) && error.response?.status === 422) {
      throw new AppError(409, 'The carrier refused the purchase. The order may already be purchased.', { cause: error });
    }
    throw error;
  }
};

/** Creates the order with EasyPost and buys its label. This spends money. */
export const buyEasyPostLabel = async (
  order: Order,
  rate: QuotedRate,
  customerName: string,
): Promise<CarrierOrderData> => {
  const carrierOrder = await easypost.createOrder({
    to_address: order.toAddress,
    from_address: WAREHOUSE_ADDRESS,
    shipments: [
      {
        parcel: LABEL_PARCEL,
        options: {
          print_custom_1: `${customerName} - ${formatShipmentTitle(order.shipments)}`,
          ...(order.isSignature && { delivery_confirmation: 'SIGNATURE' }),
        },
      },
    ],
    return_address: RETURN_ADDRESS,
  });
  return toOrderData(await buy(carrierOrder.id, rate));
};
