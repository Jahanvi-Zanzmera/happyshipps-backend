import type { Request } from 'express';
import { isValidObjectId } from 'mongoose';
import * as rateService from '../services/rateService';
import type { RateImage, RateInput } from '../services/rateService';
import { badRequest } from '../utils/appError';
import { asyncHandler, sendSuccess } from '../utils/http';

type RateFields = Partial<RateInput> & { rateId?: unknown };

/** The model checks the fields themselves when the rate is saved. */
const isRateObject = (value: unknown): value is RateFields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Rates arrive as a form with an optional image, so their fields are JSON inside the `data` field. */
const readRates = (req: Request): RateFields[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(String((req.body as { data?: unknown }).data));
  } catch (cause) {
    throw badRequest('Invalid JSON data format', { cause });
  }
  const rates = Array.isArray(parsed) ? (parsed as unknown[]) : [parsed];
  if (rates.length === 0 || !rates.every(isRateObject)) throw badRequest('Invalid JSON data format');
  return rates;
};

const readImage = ({ file }: Request): RateImage | undefined =>
  file && { content: file.buffer, mimeType: file.mimetype };

export const listRates = asyncHandler(async (_req, res) => {
  sendSuccess(res, 'Rates retrieved successfully', await rateService.listRates());
});

export const createRates = asyncHandler(async (req, res) => {
  sendSuccess(res, 'Rates created successfully', await rateService.createRates(readRates(req), readImage(req)), 201);
});

export const updateRate = asyncHandler(async (req, res) => {
  const [{ rateId, ...changes }] = readRates(req);
  if (typeof rateId !== 'string' || !isValidObjectId(rateId)) throw badRequest('Invalid rate ID format');
  const data = await rateService.updateRate(rateId, changes, readImage(req));
  sendSuccess(res, 'Rate updated successfully', data);
});

export const deleteRates = asyncHandler(async (req, res) => {
  const { ids } = req.body as { ids: string[] };
  sendSuccess(res, 'Rates deleted successfully', await rateService.deleteRates(ids));
});
