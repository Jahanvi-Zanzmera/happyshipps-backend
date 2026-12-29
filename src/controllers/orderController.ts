import type { Request } from 'express';
import { isOrderStaff } from '../constants/roles';
import * as fulfilment from '../domain/orders/fulfilment';
import * as orderListings from '../domain/orders/orderListings';
import * as orderPlacement from '../domain/orders/orderPlacement';
import * as orderStatistics from '../domain/orders/orderStatistics';
import type { NewOrder, OrderChanges, OrderFilter, ListOptions } from '../domain/orders/orders.types';
import * as orderService from '../services/orderService';
import { badRequest } from '../utils/appError';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';
import { readPagination } from '../utils/pagination';
import { ORDER_ID } from '../validations/common';

const readFilter = ({ query }: Request): OrderFilter => ({
  orderId: queryString(query.orderId),
  orderType: queryString(query.orderType),
  pickupType: queryString(query.pickupType),
  service: queryString(query.service),
  status: queryString(query.status),
  startDate: queryString(query.startDate),
  endDate: queryString(query.endDate),
  searchText: queryString(query.searchText),
});

const readOptions = ({ query }: Request): ListOptions => ({
  sort: query.sort === 'asc' ? 'asc' : 'desc',
  pagination: readPagination(query),
});

const readEstimateFilter = (req: Request): OrderFilter => {
  const filter = readFilter(req);
  if (filter.orderId && !ORDER_ID.test(filter.orderId)) throw badRequest('Invalid order ID format');
  return filter;
};

export const placeOrder = asyncHandler(async (req, res) => {
  const { userId, ...order } = req.body as NewOrder & { userId?: string };
  const data = await orderPlacement.placeOrder(currentUser(req), order, userId);
  sendSuccess(res, 'Order created successfully', data, 201);
});

export const updateOrder = asyncHandler(async (req, res) => {
  const changes = req.body as OrderChanges;
  const data = await orderPlacement.updateOrder(currentUser(req), req.params.orderId, changes);
  sendSuccess(res, 'Order updated successfully', data);
});

export const cancelOrder = asyncHandler(async (req, res) => {
  await orderService.cancelOrder(currentUser(req), req.params.orderId);
  sendSuccess(res, 'Order cancelled successfully');
});

export const deleteOrder = asyncHandler(async (req, res) => {
  const { orderId } = req.params;
  await orderService.deleteOrder(currentUser(req), orderId);
  sendSuccess(res, 'Order marked as deleted successfully', [{ orderId, isDeleted: true }]);
});

export const listOrders = asyncHandler(async (req, res) => {
  const requester = currentUser(req);
  // Customers always get their own orders, whichever user the path names.
  const userId = isOrderStaff(requester.role) ? req.params.userId : requester.userId;
  const data = await orderListings.listOrders(readFilter(req), readOptions(req), userId);
  sendSuccess(res, data.orders.length > 0 ? 'Orders fetched successfully' : 'No orders found', data);
});

export const listPickups = asyncHandler(async (req, res) => {
  const data = await orderListings.listPickups({
    startDate: queryString(req.query.startDate),
    endDate: queryString(req.query.endDate),
    searchText: queryString(req.query.searchText),
  });
  const isSearchWithoutMatch = queryString(req.query.searchText) && data.orders.length === 0;
  sendSuccess(res, isSearchWithoutMatch ? 'No matching users found' : 'Orders fetched successfully', data);
});

export const confirmPickup = asyncHandler(async (req, res) => {
  const { userId } = req.body as { userId: string };
  const data = await fulfilment.confirmPickup(currentUser(req), req.params.orderId, userId);
  sendSuccess(res, 'Order Manifest Successfully', data);
});

export const getStatistics = asyncHandler(async (req, res) => {
  const data = await orderStatistics.getCustomerStatistics(currentUser(req).userId);
  sendSuccess(res, 'User order statistics fetched successfully', data);
});

export const getFreightStatistics = asyncHandler(async (req, res) => {
  const { status } = req.query;
  if (status !== 'estimated' && status !== 'unestimated') {
    throw badRequest('Invalid status parameter. Must be "estimated" or "unestimated"');
  }
  const data = await orderStatistics.getFreightStatistics(currentUser(req).userId, status);
  sendSuccess(res, `${status} orders stats fetched successfully`, data);
});

export const listMyEstimatedOrders = asyncHandler(async (req, res) => {
  const filter = readEstimateFilter(req);
  const { userId } = currentUser(req);
  const data = await orderListings.listEstimates(filter, readOptions(req), 'started', userId);
  const message = 'Estimated user orders fetched successfully';
  sendSuccess(res, data.orders.length > 0 ? message : 'No estimated user orders found', data);
});

export const listMyUnestimatedOrders = asyncHandler(async (req, res) => {
  const filter = readEstimateFilter(req);
  const { userId } = currentUser(req);
  const data = await orderListings.listEstimates(filter, readOptions(req), 'missing', userId);
  const message = 'Unestimated user orders fetched successfully';
  sendSuccess(res, data.orders.length > 0 ? message : 'No unestimated user orders found', data);
});

/** Unlike the customers' list, this one also contains orders without a fulfilment order. */
export const listAllEstimatedOrders = asyncHandler(async (req, res) => {
  const data = await orderListings.listEstimates(readEstimateFilter(req), readOptions(req), 'any');
  const message = 'Estimated user orders fetched successfully';
  sendSuccess(res, data.orders.length > 0 ? message : 'No estimated user orders found', data);
});

export const listAllUnestimatedOrders = asyncHandler(async (req, res) => {
  const data = await orderListings.listEstimates(readEstimateFilter(req), readOptions(req), 'missing');
  const message = 'Unestimated orders fetched successfully';
  sendSuccess(res, data.orders.length > 0 ? message : 'No unestimated orders found', data);
});
