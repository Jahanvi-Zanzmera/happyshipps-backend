import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import type { ShipmentStatus } from '../constants/statuses';
import * as fulfilment from '../domain/orders/fulfilment';
import * as manualImport from '../domain/orders/manualImport';
import * as orderAdjustments from '../domain/orders/orderAdjustments';
import * as orderListings from '../domain/orders/orderListings';
import * as orderStatistics from '../domain/orders/orderStatistics';
import * as spreadsheetImport from '../domain/orders/spreadsheetImport';
import type {
  ImportedOrder,
  ManualImportResult,
  ManualMapping,
  OrderAdjustment,
  TrackingUpdate,
} from '../domain/orders/orders.types';
import * as orderService from '../services/orderService';
import { readSpreadsheet } from '../services/spreadsheetService';
import { notFound } from '../utils/appError';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';
import { readPagination } from '../utils/pagination';

/** Used when no file is uploaded, for spreadsheets that are copied to the server by hand. */
const SERVER_SPREADSHEET = path.join(process.cwd(), 'data/orders.xlsx');

const readOrderIds = (req: Request): string[] => (req.body as { orderIds: string[] }).orderIds;

export const listOrders = asyncHandler(async ({ query }, res) => {
  const data = await orderListings.listAdminOrders(
    {
      shipmentStatus: queryString(query.orderType),
      orderType: queryString(query.orderStatus),
      service: queryString(query.service),
      startDate: queryString(query.startDate),
      endDate: queryString(query.endDate),
      searchText: queryString(query.searchText),
    },
    { sort: query.sort === 'asc' ? 'asc' : 'desc', pagination: readPagination(query) },
  );
  sendSuccess(res, data.orders.length > 0 ? 'Orders fetched successfully' : 'No orders found', data);
});

export const listGeneratedOrders = asyncHandler(async ({ query }, res) => {
  const searchText = queryString(query.searchText);
  const data = await orderListings.listGeneratedOrdersByUser(readPagination(query, 'size'), searchText);
  const matching = searchText ? ` matching "${searchText}"` : '';
  sendSuccess(res, `ORDER_GENERATED orders grouped by user${matching} fetched successfully`, data);
});

export const getStatistics = asyncHandler(async (_req, res) => {
  sendSuccess(res, 'Order statistics fetched successfully', await orderStatistics.getOverallStatistics());
});

export const cancelOrder = asyncHandler(async (req, res) => {
  await orderService.cancelFulfilledOrder(req.params.orderId);
  sendSuccess(res, 'Order cancelled successfully');
});

export const manifestOrders = asyncHandler(async (req, res) => {
  const data = await fulfilment.manifestOrders(readOrderIds(req));
  sendSuccess(res, 'Eligible orders updated to MANIFEST status successfully', data);
});

export const sendOutbound = asyncHandler(async (req, res) => {
  const data = await fulfilment.sendOutbound(readOrderIds(req));
  sendSuccess(res, 'Eligible orders updated to ORDER_OUT_BOUND status successfully', data);
});

export const returnToManifest = asyncHandler(async (req, res) => {
  const data = await fulfilment.returnToManifest(readOrderIds(req));
  sendSuccess(res, 'Eligible orders updated to MANIFEST status successfully', data);
});

export const manifestByTrackingCode = asyncHandler(async (req, res) => {
  const data = await fulfilment.manifestByTrackingCode(req.params.trackingCode);
  sendSuccess(res, 'Matching order found and updated to MANIFEST', data);
});

export const updateShipmentStatus = asyncHandler(async (req, res) => {
  const { orderIds, status } = req.body as { orderIds: string[]; status: ShipmentStatus | 'DELETE' };
  if (status === 'DELETE') {
    sendSuccess(res, 'Successfully deleted orders', await fulfilment.deleteOrders(orderIds));
    return;
  }
  const data = await fulfilment.setShipmentStatus(orderIds, status);
  sendSuccess(res, `Successfully updated shipment status to ${status}`, data);
});

export const createManualOrders = asyncHandler(async (req, res) => {
  const data = await fulfilment.createManualOrders(readOrderIds(req), currentUser(req).userId);
  sendSuccess(res, 'Manual Orders Created Successfully', data);
});

export const mapManualOrders = asyncHandler(async (req, res) => {
  const data = await fulfilment.mapManualOrders(req.body as ManualMapping[], currentUser(req).userId);
  sendSuccess(res, 'Manual orders mapped successfully', data, 201);
});

export const adjustOrder = asyncHandler(async (req, res) => {
  const { orderId, price, packageDimension, shipments } = req.body as OrderAdjustment & { orderId: string };
  const data = await orderAdjustments.adjustOrder(orderId, { price, packageDimension, shipments });
  sendSuccess(res, 'Order updated successfully', data);
});

export const updateTracking = asyncHandler(async (req, res) => {
  const { trackingNumber, address } = req.body as TrackingUpdate;
  const data = await orderAdjustments.updateTracking(req.params.orderId, { trackingNumber, address });
  sendSuccess(res, 'Order updated successfully', data);
});

export const importSpreadsheet = asyncHandler(async (req, res) => {
  if (!req.file && !existsSync(SERVER_SPREADSHEET)) {
    throw notFound('Excel file not found. Please upload an .xlsx file in the "file" field.');
  }
  const rows = await readSpreadsheet(req.file?.buffer ?? SERVER_SPREADSHEET);
  sendSuccess(res, 'Orders imported successfully', await spreadsheetImport.importSpreadsheetOrders(rows));
});

const summarise = ({ created, failedOrders, labelErrors, billing }: ManualImportResult, startedAt: number): string => {
  const seconds = ((Date.now() - startedAt) / 1000).toFixed(2);
  return [
    `${created.length} orders imported successfully in ${seconds} seconds`,
    failedOrders.length > 0 ? `, ${failedOrders.length} orders failed` : '',
    labelErrors.length > 0 ? ', some labels could not be generated' : '',
    billing.billsGenerated > 0 ? `. ${billing.billsGenerated} billing records generated.` : '',
  ].join('');
};

/** Reports failures next to `data`, and fails as a whole only when nothing was imported. */
export const importManualOrders = asyncHandler(async (req, res) => {
  const startedAt = Date.now();
  const result = await manualImport.importManualOrders(req.body as ImportedOrder[], currentUser(req).userId);
  const { created, failedOrders, labelErrors, billing } = result;
  const nothingImported = failedOrders.length > 0 && created.length === 0;
  res.status(nothingImported ? 500 : 201).json({
    success: created.length > 0,
    message: summarise(result, startedAt),
    data: created,
    ...(failedOrders.length > 0 && { failedOrders }),
    ...(labelErrors.length > 0 && { labelErrors }),
    billing: {
      billsGenerated: billing.billsGenerated,
      ...(billing.errors.length > 0 && { errors: billing.errors }),
    },
  });
});
