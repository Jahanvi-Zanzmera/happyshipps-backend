import type { RequestHandler } from 'express';
import * as labelPurchase from '../domain/shipping/labelPurchase';
import * as rateQuotes from '../domain/shipping/rateQuotes';
import * as serviceSelection from '../domain/shipping/serviceSelection';
import * as weightChecks from '../domain/shipping/weightChecks';
import type { MeasuredParcel, ParcelSize, ServiceSelection } from '../domain/shipping/shipping.types';
import * as discrepancyService from '../services/discrepancyService';
import { listStoredRates as findStoredRates } from '../services/orderService';
import { badRequest } from '../utils/appError';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';
import { readPagination } from '../utils/pagination';

export const quoteCustomerRates = asyncHandler(async (req, res) => {
  const { toAddress } = req.body as { toAddress: string };
  const data = await rateQuotes.quoteCustomerRates(req.params.orderId, currentUser(req), toAddress);
  sendSuccess(res, 'Shipping rates retrieved successfully', data);
});

/** A carrier that is down is reported next to `data`, so the other carrier's rates can still be used. */
export const quoteCarrierRates = asyncHandler(async (req, res) => {
  const { parcel } = req.body as { parcel?: Partial<ParcelSize> };
  const { errors, ...data } = await rateQuotes.quoteCarrierRates(req.params.orderId, parcel);
  res.json({ success: true, message: 'Shipping rates fetched successfully', data, errors });
});

export const listStoredRates = asyncHandler(async (req, res) => {
  const data = await findStoredRates(currentUser(req), req.params.orderId);
  sendSuccess(res, 'Shipping rates fetched successfully', data);
});

export const calculateRates = asyncHandler(async (req, res) => {
  const { country, category } = req.body as { country: string; category: string };
  sendSuccess(res, 'Rates fetched successfully', await rateQuotes.calculateRates(country, category));
});

export const listCountryRates: RequestHandler = (req, res) => {
  if (!queryString(req.query.country)) throw badRequest('Country is required');
  sendSuccess(res, 'Shipping rates fetched successfully', rateQuotes.listCountryRates());
};

export const selectService = asyncHandler(async (req, res) => {
  const { rateId, service, isSignature = false } = req.body as ServiceSelection;
  const data = await serviceSelection.selectShippingService(req.params.orderId, currentUser(req), {
    rateId,
    service,
    isSignature,
  });
  const message = data.order.labelGenerationFailed
    ? 'Shipping service selected, but the label could not be generated'
    : 'Shipping service selected and label generated successfully';
  sendSuccess(res, message, data);
});

export const purchaseLabel = asyncHandler(async (req, res) => {
  const { orderId, rateId } = req.body as { orderId: string; rateId: string };
  const data = await labelPurchase.purchaseLabel({ orderId, rateId, staffId: currentUser(req).userId });
  sendSuccess(res, 'Order created successfully', data);
});

export const checkWeight = asyncHandler(async (req, res) => {
  const { appliedWeight, dimension } = req.body as MeasuredParcel;
  const check = await weightChecks.checkWeight(req.params.orderId, currentUser(req), { appliedWeight, dimension });
  sendSuccess(res, check.message, check.data, check.hasDiscrepancy ? 201 : 200);
});

export const resolveDiscrepancy = asyncHandler(async (req, res) => {
  const { price = 0 } = req.body as { price?: number };
  const data = await weightChecks.resolveDiscrepancy(req.params.orderId, price);
  sendSuccess(res, 'Weight discrepancy resolved successfully', data);
});

export const listDiscrepancies = asyncHandler(async ({ params, query }, res) => {
  const data = await discrepancyService.listDiscrepancies(
    {
      orderId: params.orderId,
      status: queryString(query.status),
      orderType: queryString(query.orderType),
      pickupType: queryString(query.pickupType),
      service: queryString(query.service),
      startDate: queryString(query.startDate),
      endDate: queryString(query.endDate),
      searchText: queryString(query.searchText),
    },
    query.sort === 'asc' ? 'asc' : 'desc',
    readPagination(query),
  );
  sendSuccess(res, 'Weight discrepancies fetched successfully', data);
});

export const getDiscrepancyStatistics = asyncHandler(async (_req, res) => {
  const data = await discrepancyService.getDiscrepancyStatistics();
  sendSuccess(res, 'Discrepancy statistics fetched successfully', data);
});
