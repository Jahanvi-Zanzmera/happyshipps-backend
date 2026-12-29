import { randomInt } from 'node:crypto';
import { Types } from 'mongoose';
import { AddressModel } from '../../models/addressModel';
import { AdminOrderModel } from '../../models/adminOrderModel';
import { CategoryModel } from '../../models/categoryModel';
import { OrderModel } from '../../models/orderModel';
import { ShippingRateModel, type QuotedRate } from '../../models/shippingRateModel';
import { UserModel } from '../../models/userModel';
import type { AuthUser } from '../../types/auth';
import { assertCanAccessOrder } from '../../utils/access';
import { AppError, badRequest, notFound } from '../../utils/appError';
import { fetchCarrierRates } from './internal/carrierRates';
import { findCatalogueRates, toQuotedRate } from './internal/catalogueRates';
import type { CarrierQuote, CountryRate, CustomerQuote, ParcelSize } from './shipping.types';

const NO_CATALOGUE_RATES = 'No shipping rates available for this destination and product category';

/** Fixed prices, in INR, shown before a customer has placed an order. */
const COUNTRY_RATES = [
  { service: 'Priority Mail', rate: 1300 },
  { service: 'Ground Advantage', rate: 540 },
  { service: 'First-Class Mail', rate: 2000 },
];
const PROVIDER_IMAGES = 'https://shippo-static.s3.amazonaws.com/providers';

/** Prices an order from the catalogue and stores the quote, so a service can be selected from it. */
export const quoteCustomerRates = async (
  orderId: string,
  requester: AuthUser,
  toAddressId: string,
): Promise<CustomerQuote> => {
  const order = await OrderModel.findById(orderId).lean();
  if (!order) throw notFound('Order not found');
  assertCanAccessOrder(requester, order);

  const category = await CategoryModel.findOne({ category: order.shipments?.category }).lean();
  if (!category) throw notFound('Product category not found');

  const toAddress = await AddressModel.findOne({ serviceId: toAddressId }).lean();
  if (!toAddress) throw notFound('Delivery address not found');
  const country = toAddress.serviceData?.country;
  if (!country) throw badRequest('Destination country not found in address');

  const matches = await findCatalogueRates(country, category._id);
  if (matches.length === 0) throw notFound(NO_CATALOGUE_RATES);

  const rates = matches.map((match) => ({
    ...toQuotedRate(match),
    shipmentId: match.rate._id.toString(),
    carrierAccountId: match.rate._id.toString(),
    imageUrl: match.rate.imageUrl ?? null,
  }));
  const quote = await ShippingRateModel.create({ orderId, rates: { available: rates } });
  return { shippingRateId: quote._id, rates };
};

/** Fetches live carrier prices for an order that ships from the administrator's pickup address. */
export const quoteCarrierRates = async (orderId: string, parcel?: Partial<ParcelSize>): Promise<CarrierQuote> => {
  const order = await OrderModel.findById(orderId).lean();
  if (!order) throw notFound('Order not found');

  const admin = await UserModel.findOne({ role: 'ADMIN' }).select('_id').lean();
  if (!admin) throw notFound('Admin not found');
  const from = await AddressModel.findOne({ userId: admin._id, addressType: 'PICKUP', isPrimary: true }).lean();
  if (!from) throw badRequest('Admin pickup address not found');
  if (!from.serviceId) throw badRequest('Admin pickup address serviceId not found');
  const to = order.toAddress ? await AddressModel.findOne({ serviceId: order.toAddress }).lean() : null;
  if (!to) throw badRequest('One or more addresses could not be fetched.');

  const { errors, ...rates } = await fetchCarrierRates({ order, from, to, parcel });
  if (rates.easypost.length === 0 && rates.shippo.length === 0) {
    // Without a carrier price the order has to be fulfilled by hand.
    await AdminOrderModel.updateOne({ orderId }, { $set: { orderType: 'MANUAL' } });
    throw new AppError(404, 'No shipping rates available for this order', { errors });
  }
  const quote = await ShippingRateModel.create({ orderId, rates });
  return { shippingRateId: quote._id, rates: quote.rates, errors };
};

export const calculateRates = async (country: string, categoryId: string): Promise<QuotedRate[]> => {
  const matches = await findCatalogueRates(country, new Types.ObjectId(categoryId));
  if (matches.length === 0) throw notFound(NO_CATALOGUE_RATES);
  return matches.map(toQuotedRate);
};

export const listCountryRates = (): CountryRate[] =>
  COUNTRY_RATES.map(({ service, rate }) => ({
    mode: 'USPS',
    id: service.toLowerCase().replace(/\s+/g, '_'),
    provider: 'USPS',
    service,
    rate: String(rate),
    currency: 'INR',
    retailRate: String(rate),
    retailCurrency: 'INR',
    listRate: String(rate),
    listCurrency: 'INR',
    // A placeholder between 3 and 6 days: no carrier is asked for an estimate here.
    estimatedDays: randomInt(3, 7),
    deliveryDate: null,
    provider_image_75: `${PROVIDER_IMAGES}/75/USPS.png`,
    provider_image_200: `${PROVIDER_IMAGES}/200/USPS.png`,
    provider_image_100: `${PROVIDER_IMAGES}/100/USPS.png`,
  }));
