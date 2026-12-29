import axios, { type AxiosInstance } from 'axios';
import { requireConfig } from '../config/env';
import type { PostalAddress, ProviderAddress } from '../types/address';

const BASE_URL = 'https://api.easypost.com/v2';
const TIMEOUT_MS = 30_000;

export interface EasyPostRate {
  id: string;
  carrier: string;
  service: string;
  rate: string;
  currency: string;
  retail_rate: string;
  retail_currency: string;
  list_rate: string;
  list_currency: string;
  est_delivery_days: number | null;
  delivery_date: string | null;
  shipment_id: string;
  carrier_account_id: string;
}

export interface EasyPostShipment {
  id?: string;
  status?: string;
  tracking_code?: string;
  parcel?: Record<string, unknown>;
  postage_label?: { id?: string; label_url?: string };
  selected_rate?: Record<string, unknown>;
  rates?: EasyPostRate[];
  tracker?: {
    id?: string;
    tracking_code?: string;
    status?: string;
    status_detail?: string;
    est_delivery_date?: string;
    public_url?: string;
  };
}

export interface EasyPostOrder {
  id: string;
  created_at: string;
  updated_at: string;
  shipments: EasyPostShipment[];
}

const client = (): AxiosInstance =>
  axios.create({
    baseURL: BASE_URL,
    timeout: TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${requireConfig('EASYPOST_PROD_API_KEY')}`,
    },
  });

const post = async <T>(path: string, payload: unknown): Promise<T> => {
  const { data } = await client().post<T>(path, payload);
  return data;
};

/** Stores an address with the provider without asking for a check. */
export const storeAddress = (address: PostalAddress): Promise<ProviderAddress> => post('/addresses', address);

/** Stores an address and returns the provider's verification results. */
export const createAddress = (address: PostalAddress, options: { verify?: boolean } = {}): Promise<ProviderAddress> =>
  post('/addresses', { address, ...options });

export const createShipment = (shipment: Record<string, unknown>): Promise<EasyPostShipment> =>
  post('/shipments', { shipment });

export const createOrder = (order: Record<string, unknown>): Promise<EasyPostOrder> => post('/orders', { order });

export const buyOrder = (orderId: string, carrier: string, service: string): Promise<EasyPostOrder> =>
  post(`/orders/${encodeURIComponent(orderId)}/buy`, { carrier, service });
