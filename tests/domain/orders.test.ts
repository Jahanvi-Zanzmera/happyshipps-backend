import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { manifestByTrackingCode, manifestOrders, sendOutbound } from '../../src/domain/orders/fulfilment';
import { importManualOrders } from '../../src/domain/orders/manualImport';
import { listOrders } from '../../src/domain/orders/orderListings';
import { importSpreadsheetOrders } from '../../src/domain/orders/spreadsheetImport';
import { AdminOrderModel } from '../../src/models/adminOrderModel';
import { BillingModel } from '../../src/models/billingModel';
import { OrderModel } from '../../src/models/orderModel';
import type { UserDocument } from '../../src/models/userModel';
import { bodyOf, send } from '../helpers/api';
import { useDatabase } from '../helpers/database';
import { bearer, createAddress, createOrder, createUser, postalAddress } from '../helpers/fixtures';

const CODE = '9400111111111111111111';

const mockAddressProvider = (): void => {
  let count = 0;
  nock('https://api.easypost.com')
    .persist()
    .post('/v2/addresses')
    .reply(201, () => ({ ...postalAddress, id: `adr_${String((count += 1)).padStart(32, 'f')}`, verifications: {} }));
};

const fulfil = (user: UserDocument, orderId: string, trackingCode?: string) =>
  AdminOrderModel.create({
    _id: `HS_9${orderId.slice(3)}`,
    userId: user._id,
    orderId,
    orderData: { shipments: trackingCode ? [{ trackingCode }] : [], events: [], rates: [] },
  });

useDatabase();

describe('placing orders', () => {
  const orderBody = (fromAddressId?: string) => ({
    fromAddressId,
    toAddress: postalAddress,
    packageDimension: { length: '50', width: 40, height: 30, weight: 100 },
    shipments: { items: ['Ring'], category: 'JEWELLERY', quantity: 1, price: 5, weight: 1 },
    note: 'Handle with care',
  });

  it('calculates the billable weight and ignores a foreign user id from customers', async () => {
    mockAddressProvider();
    const customer = await createUser();
    const other = await createUser();
    const from = await createAddress(customer);
    const response = await send('post', '/user/order', bearer(customer)).send({
      ...orderBody(from.serviceId),
      userId: other._id.toString(),
      price: 1,
      shipmentStatus: 'DELIVERED',
    });
    expect(response.status).toBe(201);
    const order = await OrderModel.findOne().lean();
    expect(order).toMatchObject({ billableWeight: 12_000, shipmentStatus: 'PENDING', note: 'Handle with care' });
    expect(order?.userId).toEqual(customer._id);
  });

  it('changes pending orders of the owner only', async () => {
    const customer = await createUser();
    const pending = await createOrder(customer);
    const shipped = await createOrder(customer, { shipmentStatus: 'IN_TRANSIT' });
    const patch = (id: string, user: UserDocument) => send('patch', `/user/order/${id}`, bearer(user)).send({ note: 'x' });
    expect((await patch(pending._id, customer)).status).toBe(200);
    expect((await patch(shipped._id, customer)).status).toBe(400);
    expect((await patch(pending._id, await createUser())).status).toBe(403);
  });
});

describe('order lists', () => {
  it('show customers their own orders, whichever user they ask for', async () => {
    const customer = await createUser();
    const other = await createUser();
    const own = await createOrder(customer);
    await createOrder(other);
    const response = await send('get', `/user/order/${other._id.toString()}`, bearer(customer));
    const { orders } = bodyOf<{ orders: { orderDetails: { orderId: string } }[] }>(response).data;
    expect(orders.map(({ orderDetails }) => orderDetails.orderId)).toEqual([own._id]);
  });

  it('are paged and leave out deleted orders', async () => {
    const customer = await createUser();
    await createOrder(customer, { isDeleted: true });
    for (let index = 0; index < 3; index += 1) await createOrder(customer);
    const options = { sort: 'desc', pagination: { page: 2, limit: 2, skip: 2 } } as const;
    const page = await listOrders({}, options, customer._id.toString());
    expect(page.orders).toHaveLength(1);
    expect(page.pageInfo).toMatchObject({ total: 3, currentPage: 2, size: 2 });
  });
});

describe('fulfilment', () => {
  it('finds an order by a barcode that wraps its tracking code', async () => {
    const customer = await createUser();
    const order = await createOrder(customer, { shipmentStatus: 'READY_TO_PICKUP' });
    await fulfil(customer, order._id, CODE);
    await manifestByTrackingCode(`42010001${CODE}`);
    expect((await AdminOrderModel.findOne().lean())?.shipmentStatus).toBe('MANIFEST');
    await expect(manifestByTrackingCode('123')).rejects.toMatchObject({ status: 404 });
  });

  it('sends only manifested orders outbound', async () => {
    const customer = await createUser();
    const ready = await createOrder(customer);
    const waiting = await createOrder(customer);
    await fulfil(customer, ready._id, CODE);
    await fulfil(customer, waiting._id, '9400222222222222222222');
    await expect(sendOutbound([ready._id])).rejects.toMatchObject({ status: 400 });
    await manifestOrders([ready._id]);
    await sendOutbound([ready._id, waiting._id]);
    const statuses = await AdminOrderModel.find().sort({ _id: 1 }).select('shipmentStatus').lean();
    expect(statuses.map(({ shipmentStatus }) => shipmentStatus)).toEqual(['ORDER_OUT_BOUND', 'ORDER_GENERATED']);
  });
});

describe('imports', () => {
  it('of manual orders keep the good ones, report the bad ones and bill by month', async () => {
    mockAddressProvider();
    const staff = await createUser({ role: 'ADMIN' });
    const customer = await createUser();
    const good = {
      metadata: { userId: customer._id.toString() },
      partyName: 'Partner',
      toAddress: postalAddress,
      fromAddress: { ...postalAddress, street1: '2 Side Street' },
      parcel: { length: 10, width: 20, height: 30, weight: 100 },
      carrier: 'USPS',
      rate: '11.5',
      trackingNumber: 'IMPORT-1',
      orderDate: '05/01/2024',
      status: 'DELIVERED' as const,
      labelUrl: 'https://deliver.goshippo.com/a.png',
    };
    nock(/amazonaws\.com/).persist().put(/.*/).reply(200);
    const result = await importManualOrders([good, { toAddress: postalAddress }], staff._id.toString());
    expect(result.created).toHaveLength(1);
    expect(result.failedOrders).toHaveLength(1);
    expect(await OrderModel.findOne({ userId: customer._id }).lean()).toMatchObject({
      price: 11.5,
      trackingNumber: 'IMPORT-1',
      orderDate: new Date('2024-01-05'),
      shipmentStatus: 'DELIVERED',
    });
    expect(await BillingModel.findOne({ userId: customer._id }).lean()).toMatchObject({ totalAmount: 11.5 });
  });

  it('of spreadsheets create billed orders and report bad rows by number', async () => {
    const customer = await createUser();
    const row = { userId: customer._id.toString(), 'Label Date': '05/01/2024', Traking: 'SHEET-1', Debit: 30, Carrier: 'USPS' };
    const result = await importSpreadsheetOrders([row, { Name: 'Private Person' }]);
    expect(result).toMatchObject({ totalOrders: 2, ordersCreated: 1, billsGenerated: 1 });
    expect(result.errors).toEqual(['[ROW 2] Missing required fields: userId, Label Date, Traking']);
    expect(await OrderModel.findOne().lean()).toMatchObject({ trackingNumber: 'SHEET-1', price: 30, invoiced: true });
    expect(await BillingModel.findOne().lean()).toMatchObject({ totalAmount: 30, orders: [expect.any(String)] });
  });
});
