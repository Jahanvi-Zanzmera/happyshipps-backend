import { isAxiosError } from 'axios';
import * as easypost from '../../../integrations/easypost';
import * as shippo from '../../../integrations/shippo';
import type { Address } from '../../../models/addressModel';
import type { Order } from '../../../models/orderModel';
import type { QuotedRate } from '../../../models/shippingRateModel';
import { AppError } from '../../../utils/appError';
import { logger } from '../../../utils/logger';
import type { CarrierErrors, ParcelSize } from '../shipping.types';
import { LABEL_PARCEL } from './shippingProfile';

/** Part of the stored rate format; clients receive it unchanged. */
const RATE_MODE = 'test';

const fromEasyPost = (rate: easypost.EasyPostRate): QuotedRate => ({
  id: rate.id,
  provider: rate.carrier,
  mode: RATE_MODE,
  service: rate.service,
  rate: rate.rate,
  currency: rate.currency,
  retailRate: rate.retail_rate,
  retailCurrency: rate.retail_currency,
  listRate: rate.list_rate,
  listCurrency: rate.list_currency,
  estimatedDays: rate.est_delivery_days,
  deliveryDate: rate.delivery_date,
  shipmentId: rate.shipment_id,
  carrierAccountId: rate.carrier_account_id,
});

/** Shippo has no list price or delivery date, so the amount stands in for the first. */
const fromShippo = (rate: shippo.ShippoRate): QuotedRate => ({
  mode: RATE_MODE,
  id: rate.object_id,
  provider: rate.provider,
  service: rate.servicelevel.name,
  rate: rate.amount,
  currency: rate.currency,
  retailRate: rate.amount_local,
  retailCurrency: rate.currency_local,
  listRate: rate.amount,
  listCurrency: rate.currency,
  estimatedDays: rate.estimated_days,
  deliveryDate: null,
  shipmentId: rate.shipment,
  carrierAccountId: rate.carrier_account,
});

const toShippoAddress = ({ serviceData }: Address): Record<string, unknown> => ({
  name: serviceData?.name,
  street1: serviceData?.street1,
  street2: serviceData?.street2,
  city: serviceData?.city,
  state: serviceData?.state,
  zip: serviceData?.zip,
  country: serviceData?.country,
  phone: serviceData?.phone,
  email: serviceData?.email,
});

export interface CarrierRequest {
  order: Order;
  from: Address;
  to: Address;
  /** Only EasyPost quotes for the measured size; Shippo always gets the standard parcel. */
  parcel?: Partial<ParcelSize>;
}

const fetchEasyPostRates = async ({ order, from, to, parcel }: CarrierRequest): Promise<QuotedRate[]> => {
  const { rates = [] } = await easypost.createShipment({
    to_address: { id: to.serviceId },
    from_address: { id: from.serviceId },
    parcel: {
      length: parcel?.length ?? LABEL_PARCEL.length,
      width: parcel?.width ?? LABEL_PARCEL.width,
      height: parcel?.height ?? LABEL_PARCEL.height,
      weight: LABEL_PARCEL.weight,
    },
    options: order.isSignature ? { delivery_confirmation: 'SIGNATURE' } : { label_format: 'PDF' },
  });
  return rates.map(fromEasyPost);
};

const fetchShippoRates = async ({ order, from, to }: CarrierRequest): Promise<QuotedRate[]> => {
  const { rates = [] } = await shippo.createShipment({
    address_to: toShippoAddress(to),
    address_from: toShippoAddress(from),
    parcels: [{ ...LABEL_PARCEL, mass_unit: 'oz', distance_unit: 'in' }],
    ...(order.isSignature && { extra: { signature_confirmation: true } }),
  });
  return rates.map(fromShippo);
};

/** Describes a failure without the request details, which contain the carrier API key. */
const describeFailure = (carrier: string, error: unknown): string => {
  logger.warn(`${carrier} rates could not be fetched`, error);
  if (error instanceof AppError) return error.message;
  if (isAxiosError<{ error?: { message?: unknown } }>(error)) {
    const message = error.response?.data?.error?.message;
    if (typeof message === 'string') return message;
  }
  return `${carrier} API Error`;
};

export interface CarrierRates {
  easypost: QuotedRate[];
  shippo: QuotedRate[];
  errors: CarrierErrors;
}

/** Asks both carriers at once; one failing does not stop the other. */
export const fetchCarrierRates = async (request: CarrierRequest): Promise<CarrierRates> => {
  const [easyPostResult, shippoResult] = await Promise.allSettled([
    fetchEasyPostRates(request),
    fetchShippoRates(request),
  ]);
  return {
    easypost: easyPostResult.status === 'fulfilled' ? easyPostResult.value : [],
    shippo: shippoResult.status === 'fulfilled' ? shippoResult.value : [],
    errors: {
      easyPostError: easyPostResult.status === 'rejected' ? describeFailure('EasyPost', easyPostResult.reason) : null,
      shippoError: shippoResult.status === 'rejected' ? describeFailure('Shippo', shippoResult.reason) : null,
    },
  };
};
