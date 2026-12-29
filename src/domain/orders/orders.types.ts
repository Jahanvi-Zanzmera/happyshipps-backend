import type { Types } from 'mongoose';
import type { ShipmentStatus } from '../../constants/statuses';
import type { AdminOrder, CarrierOrderData } from '../../models/adminOrderModel';
import type { Order, OrderContents, PackageDimension } from '../../models/orderModel';
import type { QuotedRate } from '../../models/shippingRateModel';
import type { PostalAddress } from '../../types/address';
import type { AddressView } from '../../utils/addressView';
import type { PageInfo, Pagination } from '../../utils/pagination';

export type WithId<T extends { _id: unknown }> = Omit<T, '_id'> & { id: T['_id'] };
/** An order returned with `orderId` in place of `_id`. */
export type OrderResponse = Omit<Order, '_id'> & { orderId: string };

// --- Listings -------------------------------------------------------------------------------------------------------

export interface OrderFilter {
  orderId?: string;
  /** Shipment status, or `ADMIN` for orders that are ready but not yet fulfilled. */
  orderType?: string;
  pickupType?: string;
  service?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  searchText?: string;
}

export interface ListOptions {
  sort: 'asc' | 'desc';
  pagination: Pagination;
}

export interface AdminOrderFilter {
  shipmentStatus?: string;
  orderType?: string;
  service?: string;
  startDate?: string;
  endDate?: string;
  searchText?: string;
}

/** Whether staff have created a fulfilment order for the customer's order. */
export type Fulfilment = 'any' | 'started' | 'missing';

export interface OrderPage<T> {
  orders: T[];
  pageInfo?: PageInfo;
}

export interface PersonView {
  id?: Types.ObjectId;
  userName?: string;
  email?: string;
  phoneNumber?: string;
  address: AddressView | null;
}

export interface SelectedRateView {
  service?: string;
  rateId?: string;
  rate?: QuotedRate | null;
  estimatedDays?: string | null;
}

export interface OrderListItem {
  id: string;
  receiverDetails: AddressView | null;
  senderDetails: PersonView;
  orderDetails: Record<string, unknown> & { shippingRate: { selectedRate?: SelectedRateView } };
  adminPickupAddress: PersonView;
}

export interface EstimateListItem {
  id: string;
  receiverDetails: AddressView;
  senderDetails: PersonView;
  orderDetails: Record<string, unknown> & { shippingRate: { selectedRate?: SelectedRateView } };
}

export interface AdminOrderListItem {
  /** Id of the fulfilment order; `orderDetails.userOrderId` is the customer's. */
  orderId: string;
  receiverDetails: AddressView | null;
  senderDetails: PersonView | null;
  orderDetails: Record<string, unknown>;
}

export interface CustomerPickup {
  userId: string;
  userName: string;
  email: string;
  phoneNumber: string;
  orderCount: number;
  pickupAddress: Required<Omit<PostalAddress, 'company' | 'email'>> & { email: string | null };
}

export interface PickupFilter {
  startDate?: string;
  endDate?: string;
  searchText?: string;
}

export interface PickupList {
  orders: CustomerPickup[];
  pageInfo: { total: number };
}

export interface GeneratedOrdersOfUser {
  userId: Types.ObjectId | null;
  userName?: string;
  email?: string;
  phoneNumber?: string;
  orders: Record<string, unknown>[];
  orderCount: number;
}

export interface GeneratedOrdersPage {
  users: GeneratedOrdersOfUser[];
  total: number;
  currentPage: number;
  size: number;
  totalPages: number;
  totalOrders: number;
}

// --- Statistics -----------------------------------------------------------------------------------------------------

export interface OrderStatistics {
  totalOrders: number;
  pendingOrders: number;
  approvedOrders: number;
}

export interface FreightStatistics {
  totalFreightCharge: number;
  totalOrders: number;
}

// --- Placing and changing orders ------------------------------------------------------------------------------------

export interface NewOrder {
  toAddress: PostalAddress;
  fromAddressId?: string;
  shipments: OrderContents;
  packageDimension: PackageDimension;
  note?: string;
}

export interface OrderChanges {
  toAddress?: PostalAddress;
  fromAddress?: string;
  shipments?: OrderContents;
  packageDimension?: Partial<PackageDimension>;
  note?: string;
}

export interface OrderAdjustment {
  price?: number;
  packageDimension?: Partial<PackageDimension>;
  shipments?: Partial<OrderContents>;
}

export interface TrackingUpdate {
  trackingNumber?: string;
  address?: PostalAddress;
}

// --- Fulfilment -----------------------------------------------------------------------------------------------------

export interface StatusMove {
  updatedCount: number;
  totalOrdersRequested: number;
  eligibleOrdersUpdated: number;
  updatedOrders: Omit<AdminOrder, '_id'>[];
}

export interface ShipmentStatusUpdate extends StatusMove {
  notFoundOrders: string[];
}

export interface DeletedOrders {
  adminOrdersDeleted: number;
  ordersDeleted: number;
  totalOrdersRequested: number;
  eligibleOrdersDeleted: number;
  notFoundOrders: string[];
}

export type ScannedOrder = WithId<AdminOrder> & Partial<Pick<Order, 'packageDimension' | 'shipments'>>;

export interface ManualMapping {
  metadata: { orderId: string; userId?: string };
  orderData?: CarrierOrderData & { serviceName?: string };
  trackingNumber?: string;
}

// --- Imports --------------------------------------------------------------------------------------------------------

export interface ImportedOrder {
  metadata?: { userId?: string };
  toAddress?: PostalAddress;
  fromAddress?: PostalAddress;
  parcel?: Partial<PackageDimension>;
  carrier?: string;
  service?: string;
  rate?: string | number;
  trackingNumber?: string;
  orderDate?: string;
  shippingDate?: string;
  partyName?: string;
  status?: ShipmentStatus;
  note?: string;
}

export interface ImportedOrderResult {
  id: string;
  userId: Types.ObjectId;
  orderId: string;
  trackingNumber: string | null;
  shipmentStatus: ShipmentStatus;
  serviceName: string | null;
  labelUrl: string | null;
}

export interface FailedImport {
  index: number;
  order: ImportedOrder;
  error: string;
}

export interface ManualImportResult {
  created: ImportedOrderResult[];
  failedOrders: FailedImport[];
  labelErrors: string[];
  billing: { billsGenerated: number; errors: string[] };
}

export type SpreadsheetRow = Record<string, unknown>;

export interface SpreadsheetImportResult {
  totalOrders: number;
  ordersCreated: number;
  addressesCreated: number;
  billsGenerated: number;
  errors: string[];
  failedRows: SpreadsheetRow[];
}

