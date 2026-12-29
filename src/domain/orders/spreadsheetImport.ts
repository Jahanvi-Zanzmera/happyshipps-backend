import { randomUUID } from 'node:crypto';
import { isValidObjectId } from 'mongoose';
import { AddressModel } from '../../models/addressModel';
import { AdminOrderModel } from '../../models/adminOrderModel';
import { OrderModel } from '../../models/orderModel';
import { badRequest } from '../../utils/appError';
import { mapWithConcurrency } from '../../utils/concurrency';
import { generateOrderId } from '../../utils/ids';
import { logger } from '../../utils/logger';
import { runInTransaction } from '../../utils/transaction';
import type { ImportedCharge } from '../billing/billing.types';
import { createImportedBills } from '../billing/importedBills';
import { cellText, parseAddressText, parseSpreadsheetDate } from './internal/importParsing';
import type { SpreadsheetImportResult, SpreadsheetRow } from './orders.types';

const CONCURRENT_ROWS = 10;
const DEFAULT_CARRIER = 'DEFAULT';

/** Imported addresses are not registered with the provider, so they get an id of the same kind. */
const generateServiceId = (): string => `addr_${randomUUID().replaceAll('-', '').slice(0, 16)}`;

interface ImportedRow {
  charge: ImportedCharge;
  hasAddress: boolean;
}

const importRow = (row: SpreadsheetRow): Promise<ImportedRow> =>
  runInTransaction(async (session) => {
    const userId = cellText(row.userId);
    const orderDate = parseSpreadsheetDate(row['Label Date']);
    const price = Number(row.Debit) || 0;
    const consignee = cellText(row.Name);
    const carrier = cellText(row.Carrier);
    const orderId = await generateOrderId(OrderModel, session);

    let toAddress: string | null = null;
    if (row.Address) {
      toAddress = generateServiceId();
      const serviceData = {
        ...parseAddressText(row.Address),
        id: toAddress,
        name: consignee,
        company: cellText(row.Party),
        country: cellText(row.Country),
        email: '',
      };
      await AddressModel.create(
        [{ userId, addressType: 'DELIVERY', serviceName: 'EASYPOST', serviceId: toAddress, serviceData }],
        { session },
      );
    }
    const pickup = await AddressModel.findOne({ userId, addressType: 'PICKUP', isPrimary: true, isDeleted: false })
      .session(session)
      .lean();

    const shared = {
      _id: orderId,
      userId,
      orderDate,
      toAddress,
      fromAddress: pickup?.serviceId ?? null,
      price,
      shipmentStatus: 'DELIVERED' as const,
      serviceName: carrier,
      invoiced: true,
    };
    const contents = { items: [''], category: '', quantity: 1, price: 0, SKU: '', HSNCode: '', weight: 0 };
    await OrderModel.create(
      [
        {
          ...shared,
          shipments: contents,
          pickupStatus: 'PICKUP_DONE',
          trackingNumber: cellText(row.Traking),
          billableWeight: 0,
          consignee,
        },
      ],
      { session },
    );
    await AdminOrderModel.create(
      [{ ...shared, orderId, orderType: 'SYSTEM', orderData: { shipments: [contents], events: [], rates: [] } }],
      { session },
    );
    return {
      charge: { orderId, userId, orderDate, price, carrier: carrier || DEFAULT_CARRIER },
      hasAddress: toAddress !== null,
    };
  });

/** Reasons a row cannot be imported. Row contents stay out of messages, as they hold personal data. */
const findProblem = (row: SpreadsheetRow): string | undefined => {
  const missing = ['userId', 'Label Date', 'Traking'].filter((column) => !row[column]);
  if (missing.length > 0) return `Missing required fields: ${missing.join(', ')}`;
  return isValidObjectId(cellText(row.userId)) ? undefined : 'Invalid userId';
};

/** Imports delivered orders from a spreadsheet and bills them. Rows that fail are reported, not fatal. */
export const importSpreadsheetOrders = async (rows: SpreadsheetRow[]): Promise<SpreadsheetImportResult> => {
  if (rows.length === 0) throw badRequest('No data found in the Excel file');
  const errors: string[] = [];
  const failedRows: SpreadsheetRow[] = [];
  const fail = (index: number, row: SpreadsheetRow, reason: string): undefined => {
    errors.push(`[ROW ${index + 1}] ${reason}`);
    failedRows.push(row);
    return undefined;
  };

  const results = await mapWithConcurrency(rows, CONCURRENT_ROWS, async (row, index) => {
    const problem = findProblem(row);
    if (problem) return fail(index, row, problem);
    try {
      return await importRow(row);
    } catch (error) {
      logger.error('Spreadsheet row could not be imported', { row: index + 1, error });
      return fail(index, row, 'Error processing row');
    }
  });
  const imported = results.filter((result) => result !== undefined);
  const billing = await createImportedBills(imported.map(({ charge }) => charge));
  return {
    totalOrders: rows.length,
    ordersCreated: imported.length,
    addressesCreated: imported.filter(({ hasAddress }) => hasAddress).length,
    billsGenerated: billing.billsGenerated,
    errors: [...errors, ...billing.errors],
    failedRows,
  };
};
