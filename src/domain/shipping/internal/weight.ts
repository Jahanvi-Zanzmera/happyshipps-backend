import type { PackageDimension } from '../../../models/orderModel';

const DIMENSIONAL_FACTOR = 5000;
const GRAMS_PER_KILOGRAM = 1000;

type Dimensions = Pick<PackageDimension, 'length' | 'width' | 'height'>;

export const dimensionalWeightKg = ({ length, width, height }: Dimensions): number =>
  (length * width * height) / DIMENSIONAL_FACTOR;

/** Customers pay for the larger of the actual and the dimensional weight. */
export const billableWeightGrams = (parcel: PackageDimension): number =>
  Math.max(parcel.weight, dimensionalWeightKg(parcel) * GRAMS_PER_KILOGRAM);
