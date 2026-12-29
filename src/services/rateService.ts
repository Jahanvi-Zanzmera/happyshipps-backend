import type { DeleteResult } from 'mongodb';
import { uploadFile } from '../integrations/storage';
import { RateModel, type Rate } from '../models/rateModel';
import { notFound } from '../utils/appError';
import { renameId } from '../utils/documents';

export type RateInput = Pick<Rate, 'service' | 'carrier' | 'rateDetails'> & { imageUrl?: string };

export interface RateImage {
  content: Buffer;
  mimeType: string;
}

const uploadRateImage = ({ content, mimeType }: RateImage, folder = ''): Promise<string> =>
  uploadFile(content, `rates/${folder}${Date.now()}.${mimeType.replace('image/', '')}`, mimeType);

/** Keeps only editable fields; the rest of a client's object is ignored. */
const toDocument = ({ service, carrier, rateDetails, imageUrl }: Partial<RateInput>): Partial<RateInput> =>
  Object.fromEntries(
    Object.entries({ service, carrier, rateDetails, imageUrl }).filter(([, value]) => value !== undefined),
  );

export const listRates = async () => (await RateModel.find().sort({ createdAt: -1 }).lean()).map(renameId);

export const createRates = async (inputs: Partial<RateInput>[], image?: RateImage) => {
  const imageUrl = image && (await uploadRateImage(image));
  const documents = inputs.map((input) => new RateModel({ ...toDocument(input), ...(image && { imageUrl }) }));
  // Every rate is checked first, so an invalid one does not leave the list half saved.
  await Promise.all(documents.map((document) => document.validate()));
  const rates = await RateModel.create(documents);
  return rates.map((rate) => renameId(rate.toObject()));
};

export const updateRate = async (rateId: string, input: Partial<RateInput>, image?: RateImage) => {
  if (!(await RateModel.exists({ _id: rateId }))) throw notFound('Rate not found');
  const imageUrl = image && (await uploadRateImage(image, `${rateId}/`));
  const rate = await RateModel.findByIdAndUpdate(
    rateId,
    { $set: { ...toDocument(input), ...(imageUrl && { imageUrl }) } },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!rate) throw notFound('Rate not found');
  return renameId(rate);
};

export const deleteRates = async (ids: string[]): Promise<DeleteResult> => {
  const result = await RateModel.deleteMany({ _id: { $in: ids } });
  if (result.deletedCount === 0) throw notFound('No rates found to delete');
  return result;
};
