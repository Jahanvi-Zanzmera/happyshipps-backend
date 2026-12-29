import { Types } from 'mongoose';
import { RateModel, type Rate, type RateDetail } from '../../../models/rateModel';
import type { QuotedRate } from '../../../models/shippingRateModel';

export interface CatalogueMatch {
  rate: Rate;
  detail: RateDetail;
}

/** Active catalogue prices for a destination country and product category. */
export const findCatalogueRates = async (country: string, categoryId: Types.ObjectId): Promise<CatalogueMatch[]> => {
  const rates = await RateModel.find({
    rateDetails: { $elemMatch: { country, status: true, category: categoryId } },
  }).lean();
  return rates.flatMap((rate) =>
    rate.rateDetails
      .filter(
        (detail) =>
          detail.status && detail.country.includes(country) && detail.category.some((id) => id.equals(categoryId)),
      )
      .map((detail) => ({ rate, detail })),
  );
};

export const toQuotedRate = ({ rate, detail }: CatalogueMatch): QuotedRate => ({
  mode: 'test',
  id: new Types.ObjectId().toString(),
  provider: rate.carrier,
  service: rate.service,
  rate: detail.rate,
  currency: detail.currency,
  retailRate: detail.rate,
  retailCurrency: detail.currency,
  listRate: detail.rate,
  listCurrency: detail.currency,
  estimatedDays: detail.estimatedDays,
  deliveryDate: null,
  signatureRate: detail.signatureRate,
});
