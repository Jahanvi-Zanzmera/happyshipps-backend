import axios, { type AxiosInstance } from 'axios';
import { requireConfig } from '../config/env';

const BASE_URL = 'https://api.goshippo.com';
const TIMEOUT_MS = 30_000;

export interface ShippoRate {
  object_id: string;
  provider: string;
  servicelevel: { name: string };
  amount: string;
  currency: string;
  amount_local: string;
  currency_local: string;
  estimated_days: number | null;
  shipment: string;
  carrier_account: string;
}

export interface ShippoOrder {
  object_id: string;
  placed_at?: string;
  weight?: string;
  line_items?: { object_id?: string; title?: string }[];
  parcels?: { length?: string; width?: string; height?: string; weight?: string }[];
}

export interface ShippoTransaction {
  object_id: string;
  object_created?: string;
  object_updated?: string;
  status?: string;
  tracking_number?: string;
  tracking_status?: string;
  tracking_status_details?: string;
  tracking_url_provider?: string;
  eta?: string;
  label_url?: string;
  parcel?: string;
  rate?: {
    object_id: string;
    servicelevel_name: string;
    provider: string;
    amount: string;
    currency: string;
  };
}

const client = (): AxiosInstance =>
  axios.create({
    baseURL: BASE_URL,
    timeout: TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `ShippoToken ${requireConfig('SHIPPO_PROD_API_KEY')}`,
    },
  });

const post = async <T>(path: string, payload: unknown): Promise<T> => {
  const { data } = await client().post<T>(path, payload);
  return data;
};

export const createShipment = (shipment: Record<string, unknown>): Promise<{ rates?: ShippoRate[] }> =>
  post('/shipments', shipment);

export const createOrder = (order: Record<string, unknown>): Promise<ShippoOrder> => post('/orders', order);

/** Buys a label. */
export const createTransaction = (transaction: Record<string, unknown>): Promise<ShippoTransaction> =>
  post('/transactions/', transaction);
