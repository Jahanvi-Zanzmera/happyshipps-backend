import { setTimeout as sleep } from 'node:timers/promises';
import { isValidObjectId } from 'mongoose';
import { storeAddress } from '../../integrations/easypost';
import { AddressModel, type Address } from '../../models/addressModel';
import { AdminOrderModel, type AdminOrder } from '../../models/adminOrderModel';
import { OrderModel } from '../../models/orderModel';
import { toPostalAddress } from '../../services/addressService';
import { uploadLabel } from '../../services/labelService';
import type { PostalAddress, ProviderAddress } from '../../types/address';
import { AppError, badRequest } from '../../utils/appError';
import { mapWithConcurrency, withTimeout } from '../../utils/concurrency';
import { generateOrderId } from '../../utils/ids';
import { logger } from '../../utils/logger';
import { runInTransaction } from '../../utils/transaction';
import type { ImportedCharge } from '../billing/billing.types';
import { createImportedBills } from '../billing/importedBills';
import { billableWeightGrams } from '../shipping/internal/weight';
import { isEmptyAddress, isNameOnly, isSameAddress, parseImportDate } from './internal/importParsing';
import type { FailedImport, ImportedOrder, ImportedOrderResult, ManualImportResult } from './orders.types';

const CONCURRENT_ORDERS = 8;
const ADDRESS_ATTEMPTS = 3;
const ADDRESS_TIMEOUT_MS = 5_000;
const RETRY_DELAY_MS = 500;
const LABEL_TIMEOUT_MS = 10_000;

interface Sender {
  serviceId: string | null;
  address?: PostalAddress;
  /** Set when the address is new and has to be stored with the order. */
  created?: { address: ProviderAddress; isPrimary: boolean };
}

const storeWithRetry = async (input: PostalAddress): Promise<ProviderAddress> => {
  const address = toPostalAddress(input);
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await withTimeout(storeAddress(address), ADDRESS_TIMEOUT_MS, 'Address provider timed out');
    } catch (cause) {
      if (attempt === ADDRESS_ATTEMPTS) {
        throw new AppError(502, 'Failed to create address in EasyPost after multiple attempts', { cause });
      }
      await sleep(RETRY_DELAY_MS * 2 ** (attempt - 1));
    }
  }
};

/** Ships from the customer's primary pickup address unless the import names a different one. */
const resolveSender = async (userId: string, fromAddress?: PostalAddress): Promise<Sender> => {
  const primary = await AddressModel.findOne({
    userId,
    addressType: 'PICKUP',
    isPrimary: true,
    isDeleted: false,
  }).lean();
  const usePrimary =
    !fromAddress || isEmptyAddress(fromAddress) || isSameAddress(primary?.serviceData ?? {}, fromAddress);
  if (usePrimary) return { serviceId: primary?.serviceId ?? null, address: primary?.serviceData };
  const address = await storeWithRetry(fromAddress);
  return { serviceId: address.id, address, created: { address, isPrimary: !primary } };
};

const resolveReceiver = async (toAddress?: PostalAddress) => {
  if (!toAddress || isEmptyAddress(toAddress)) return { consignee: null, address: undefined };
  const consignee = toAddress.name || null;
  return isNameOnly(toAddress)
    ? { consignee, address: undefined }
    : { consignee, address: await storeWithRetry(toAddress) };
};

const newAddress = (
  userId: string,
  address: ProviderAddress,
  type: Pick<Address, 'addressType' | 'isPrimary'>,
) => ({ userId, ...type, serviceName: 'EASYPOST' as const, serviceId: address.id, serviceData: address });

const createOrder = async (
  input: ImportedOrder,
  userId: string,
  staffId: string,
  sender: Sender,
  receiver: Awaited<ReturnType<typeof resolveReceiver>>,
): Promise<AdminOrder> => {
  const { parcel, carrier = '', service = '', rate, trackingNumber, status } = input;
  const packageDimension = {
    length: parcel?.length || 0,
    width: parcel?.width || 0,
    height: parcel?.height || 0,
    weight: parcel?.weight || 0,
  };
  const addresses = [
    ...(sender.created
      ? [newAddress(userId, sender.created.address, { addressType: 'PICKUP', isPrimary: sender.created.isPrimary })]
      : []),
    ...(receiver.address ? [newAddress(userId, receiver.address, { addressType: 'DELIVERY', isPrimary: false })] : []),
  ];

  return runInTransaction(async (session) => {
    if (addresses.length > 0) await AddressModel.create(addresses, { session, ordered: true });
    const orderId = await generateOrderId(OrderModel, session);
    const shared = {
      _id: orderId,
      userId,
      toAddress: receiver.address?.id ?? null,
      fromAddress: sender.serviceId,
      orderDate: parseImportDate(input.orderDate),
      shippingDate: parseImportDate(input.shippingDate),
      price: Number.parseFloat(String(rate)) || 0,
      serviceName: carrier,
      invoiced: true,
    };
    await OrderModel.create(
      [
        {
          ...shared,
          consignee: receiver.consignee,
          packageDimension,
          shipments: { items: ['Ring'], category: 'FASHION ACCESSORIES', quantity: 1, price: 0, SKU: '', HSNCode: '' },
          shipmentStatus: status || 'READY_TO_PICKUP',
          pickupStatus: 'PICKUP_SCHEDULE',
          trackingNumber: trackingNumber || null,
          billableWeight: billableWeightGrams(packageDimension),
          note: input.note || '',
        },
      ],
      { session },
    );
    const [adminOrder] = await AdminOrderModel.create(
      [
        {
          ...shared,
          orderId,
          orderCreatorId: staffId,
          orderType: 'MANUAL',
          shipmentStatus: status || 'ORDER_GENERATED',
          ...(trackingNumber && {
            orderData: {
              shipments: [{ trackingCode: trackingNumber, selectedRate: { rate: rate || 0, service, carrier } }],
              events: [],
              rates: [],
            },
          }),
        },
      ],
      { session },
    );
    return adminOrder.toObject();
  });
};

interface Imported {
  result: ImportedOrderResult;
  charge: ImportedCharge;
  labelError?: string;
}

const importOrder = async (input: ImportedOrder, index: number, staffId: string): Promise<Imported> => {
  const userId = input.metadata?.userId;
  if (!userId) throw badRequest(`Order #${index + 1} is missing required metadata (userId)`);
  if (!isValidObjectId(userId)) throw badRequest(`Order #${index + 1} has an invalid userId`);

  const [sender, receiver] = await Promise.all([
    resolveSender(userId, input.fromAddress),
    resolveReceiver(input.toAddress),
  ]);
  const adminOrder = await createOrder(input, userId, staffId, sender, receiver);
  const { orderId, orderDate, price, serviceName, shipmentStatus } = adminOrder;

  let labelUrl: string | null = null;
  let labelError: string | undefined;
  if (input.trackingNumber && sender.address && receiver.address) {
    try {
      labelUrl = await withTimeout(
        uploadLabel({
          orderId,
          senderName: input.partyName || 'Shipper',
          serviceName: input.carrier ?? '',
          consignee: { ...receiver.address, name: receiver.consignee || 'Consignee' },
          trackingNumber: input.trackingNumber,
        }),
        LABEL_TIMEOUT_MS,
        'Label generation timed out',
      );
      await OrderModel.updateOne({ _id: orderId }, { $set: { labelUrl } });
    } catch (error) {
      logger.error('Label of an imported order could not be created', { orderId, error });
      labelError = `Failed to generate label for order #${index + 1} (${orderId})`;
    }
  }
  return {
    result: {
      id: orderId,
      userId: adminOrder.userId,
      orderId,
      trackingNumber: input.trackingNumber || null,
      shipmentStatus,
      serviceName,
      labelUrl,
    },
    charge: { orderId, userId, orderDate, price: price ?? 0, carrier: input.carrier ?? '' },
    labelError,
  };
};

/** Imports orders shipped outside the system and bills them. Orders that fail are reported, not fatal. */
export const importManualOrders = async (orders: ImportedOrder[], staffId: string): Promise<ManualImportResult> => {
  const failedOrders: FailedImport[] = [];
  const results = await mapWithConcurrency(orders, CONCURRENT_ORDERS, async (order, index) => {
    try {
      return await importOrder(order, index, staffId);
    } catch (error) {
      logger.error('Order could not be imported', { index, error });
      failedOrders.push({
        index,
        order,
        error: error instanceof AppError ? error.message : 'The order could not be imported',
      });
      return undefined;
    }
  });
  const imported = results.filter((result) => result !== undefined);
  return {
    created: imported.map(({ result }) => result),
    failedOrders,
    labelErrors: imported.flatMap(({ labelError }) => labelError ?? []),
    billing: await createImportedBills(imported.map(({ charge }) => charge)),
  };
};
