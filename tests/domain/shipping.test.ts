import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { purchaseLabel } from '../../src/domain/shipping/labelPurchase';
import { quoteCarrierRates } from '../../src/domain/shipping/rateQuotes';
import { checkWeight, resolveDiscrepancy } from '../../src/domain/shipping/weightChecks';
import { AdminOrderModel } from '../../src/models/adminOrderModel';
import { OrderModel } from '../../src/models/orderModel';
import { ShippingRateModel } from '../../src/models/shippingRateModel';
import { send } from '../helpers/api';
import { useDatabase } from '../helpers/database';
import { asRequester, createAddress, createOrder, createUser } from '../helpers/fixtures';

const EASYPOST = 'https://api.easypost.com';
const SHIPPO = 'https://api.goshippo.com';
const LABEL_URL = 'https://easypost-files.s3.us-west-2.amazonaws.com/a.png';

const createShippableOrder = async () => {
  const admin = await createUser({ role: 'ADMIN' });
  await createAddress(admin);
  const customer = await createUser();
  const from = await createAddress(customer);
  const to = await createAddress(customer, 'DELIVERY');
  const order = await createOrder(customer, { fromAddress: from.serviceId, toAddress: to.serviceId });
  return { admin, customer, order };
};

const carrierOrder = {
  id: 'order_1',
  created_at: '2024-01-01',
  updated_at: '2024-01-02',
  shipments: [
    {
      id: 'shp_1',
      tracking_code: '9400100000000000000001',
      postage_label: { id: 'pl_1', label_url: LABEL_URL },
      selected_rate: { id: 'rate_1', rate: '7.10' },
    },
  ],
};

useDatabase();

describe('carrier quotes', () => {
  it('still contain one carrier when the other fails, without its error details', async () => {
    const { order } = await createShippableOrder();
    nock(EASYPOST).post('/v2/shipments').reply(500);
    nock(SHIPPO)
      .post(/shipments/)
      .reply(201, {
        rates: [{ object_id: 'rate_2', provider: 'USPS', servicelevel: { name: 'Ground' }, amount: '5.00' }],
      });
    const quote = await quoteCarrierRates(order._id);
    expect(quote.rates).toMatchObject({ easypost: [], shippo: [{ id: 'rate_2', rate: '5.00' }] });
    expect(quote.errors).toEqual({ easyPostError: 'EasyPost API Error', shippoError: null });
  });

  it('switch an order to manual fulfilment when no carrier has a price', async () => {
    const { order } = await createShippableOrder();
    nock(EASYPOST).post('/v2/shipments').reply(200, { rates: [] });
    nock(SHIPPO).post(/shipments/).reply(200, { rates: [] });
    await expect(quoteCarrierRates(order._id)).rejects.toMatchObject({ status: 404 });
    expect(await AdminOrderModel.countDocuments()).toBe(0);
  });
});

describe('label purchase', () => {
  const quote = (orderId: string) =>
    ShippingRateModel.create({
      orderId,
      rates: { easypost: [{ id: 'rate_1', provider: 'USPS', service: 'Priority', rate: '7.10' }], shippo: [] },
    });

  it('stores the label with a new fulfilment order', async () => {
    const { admin, order } = await createShippableOrder();
    await quote(order._id);
    nock(EASYPOST).post('/v2/orders').reply(201, carrierOrder);
    nock(EASYPOST).post('/v2/orders/order_1/buy').reply(200, carrierOrder);
    await purchaseLabel({ orderId: order._id, rateId: 'rate_1', staffId: admin._id.toString() });
    const stored = await AdminOrderModel.findOne({ orderId: order._id }).lean();
    expect(stored?.orderData.shipments[0]).toMatchObject({
      shipmentId: 'shp_1',
      trackingCode: '9400100000000000000001',
      postageLabel: { labelUrl: LABEL_URL },
    });
  });

  it('stores nothing when the carrier refuses', async () => {
    const { admin, order } = await createShippableOrder();
    await quote(order._id);
    nock(EASYPOST).post('/v2/orders').reply(201, carrierOrder);
    nock(EASYPOST).post('/v2/orders/order_1/buy').reply(422, { error: { message: 'no' } });
    const purchase = purchaseLabel({ orderId: order._id, rateId: 'rate_1', staffId: admin._id.toString() });
    await expect(purchase).rejects.toMatchObject({ status: 409 });
    expect(await AdminOrderModel.countDocuments()).toBe(0);
  });
});

describe('weight discrepancies', () => {
  it('open when weights differ and add the agreed charge when resolved', async () => {
    const { customer, order } = await createShippableOrder();
    const dimension = { length: 50, width: 40, height: 30 };
    const requester = asRequester(customer);
    expect((await checkWeight(order._id, requester, { appliedWeight: 12, dimension })).hasDiscrepancy).toBe(false);
    expect((await checkWeight(order._id, requester, { appliedWeight: 1, dimension })).hasDiscrepancy).toBe(true);
    await resolveDiscrepancy(order._id, 25);
    expect(await OrderModel.findById(order._id).lean()).toMatchObject({
      discrepancyStatus: 'RESOLVED',
      discrepancyCharge: 25,
    });
  });
});

describe('tracking events', () => {
  const track = (status: string) =>
    send('post', '/webhook/shippo?token=test-shippo-webhook-token').send({
      event: 'track_updated',
      data: { tracking_number: 'TRACK-1', tracking_status: { status } },
    });

  it.each([
    ['PRE_TRANSIT', 'ORDER_GENERATED'],
    ['TRANSIT', 'IN_TRANSIT'],
    ['DELIVERED', 'DELIVERED'],
    ['RETURNED', 'RETURNED'],
  ])('%s sets the status %s and is recorded', async (status, expected) => {
    const { customer, order } = await createShippableOrder();
    await AdminOrderModel.create({
      _id: 'HS_1',
      userId: customer._id,
      orderId: order._id,
      orderData: { shipments: [{ trackingCode: 'TRACK-1' }], events: [], rates: [] },
    });
    expect((await track(status)).status).toBe(200);
    const stored = await AdminOrderModel.findById('HS_1').lean();
    expect(stored?.shipmentStatus).toBe(expected);
    expect(stored?.orderData.events).toHaveLength(1);
  });
});
