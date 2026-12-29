import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { addUpCharges, billingPeriod, billStatus, dueDate } from '../../src/domain/billing/internal/billAmounts';
import { parseAddressText, parseSpreadsheetDate } from '../../src/domain/orders/internal/importParsing';
import { calculateRates, quoteCustomerRates } from '../../src/domain/shipping/rateQuotes';
import { billableWeightGrams } from '../../src/domain/shipping/internal/weight';
import { CategoryModel } from '../../src/models/categoryModel';
import { RateModel } from '../../src/models/rateModel';
import { useDatabase } from '../helpers/database';
import { asRequester, createAddress, createOrder, createUser } from '../helpers/fixtures';

useDatabase();

describe('billable weight', () => {
  it('is the larger of the actual and the dimensional weight', () => {
    expect(billableWeightGrams({ length: 50, width: 40, height: 30, weight: 100 })).toBe(12_000);
    expect(billableWeightGrams({ length: 10, width: 10, height: 10, weight: 900 })).toBe(900);
  });
});

describe('bill amounts', () => {
  it('group charges by service and add freight once', () => {
    const ground = { serviceName: 'Ground', carrier: 'USPS' };
    const totals = addUpCharges([
      { service: ground, price: 100, freight: 5 },
      { service: ground, price: 50, freight: 0 },
      { service: { serviceName: 'Air', carrier: 'USPS' }, price: 10, freight: 1 },
    ]);
    expect(totals).toEqual({
      services: [
        { ...ground, totalAmount: 150, count: 2 },
        { serviceName: 'Air', carrier: 'USPS', totalAmount: 10, count: 1 },
      ],
      totalAmount: 160,
      totalFreightCharge: 6,
      payableAmount: 166,
    });
  });

  it('cover a calendar month in UTC and are due on the 15th of the next', () => {
    const december = new Date('2024-12-31T23:59:59Z');
    expect(billingPeriod(december)).toEqual({ from: new Date('2024-12-01'), to: new Date('2024-12-31') });
    expect(dueDate(december)).toEqual(new Date('2025-01-15'));
  });

  it('have a status that follows the paid amount', () => {
    expect([billStatus(0, 10), billStatus(4, 10), billStatus(10, 10)]).toEqual(['UNPAID', 'PARTIAL_PAID', 'PAID']);
  });
});

describe('import parsing', () => {
  it('reads serial numbers and day-first dates', () => {
    expect(parseSpreadsheetDate(45_292)).toEqual(new Date('2024-01-01'));
    expect(parseSpreadsheetDate('05/02/2024')).toEqual(new Date('2024-02-05'));
  });

  it('treats a plain number as a postal code', () => {
    expect(parseAddressText(10_001)).toMatchObject({ zip: '10001', street1: '' });
    expect(parseAddressText(null)).toMatchObject({ zip: '', street1: '' });
  });
});

describe('catalogue rates', () => {
  const createCatalogue = async () => {
    const category = await CategoryModel.create({ category: 'JEWELLERY', HSNCode: '7113', items: ['Ring'] });
    const detail = {
      signatureRate: 90,
      estimatedDays: '3-5',
      country: ['US'],
      category: [category._id],
      currency: 'INR' as const,
    };
    await RateModel.create({
      service: 'Ground',
      carrier: 'USPS',
      rateDetails: [
        { ...detail, rate: 580, status: true },
        { ...detail, rate: 1, status: false },
      ],
    });
    return category;
  };

  it('are the active prices for the country and category', async () => {
    const category = await createCatalogue();
    const rates = await calculateRates('US', category._id.toString());
    expect(rates.map(({ rate }) => rate)).toEqual([580]);
    await expect(calculateRates('FR', category._id.toString())).rejects.toMatchObject({ status: 404 });
    await expect(calculateRates('US', new Types.ObjectId().toString())).rejects.toMatchObject({ status: 404 });
  });

  it('are quoted for an order to its owner only', async () => {
    await createCatalogue();
    const owner = await createUser();
    const address = await createAddress(owner, 'DELIVERY');
    const order = await createOrder(owner, { toAddress: address.serviceId });
    const quote = await quoteCustomerRates(order._id, asRequester(owner), address.serviceId ?? '');
    expect(quote.rates).toMatchObject([{ provider: 'USPS', rate: 580, signatureRate: 90 }]);
    const stranger = asRequester(await createUser());
    await expect(quoteCustomerRates(order._id, stranger, address.serviceId ?? '')).rejects.toMatchObject({ status: 403 });
  });
});
