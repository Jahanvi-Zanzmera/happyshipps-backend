import type { Request } from 'express';
import { mergeLabels as mergeLabelFiles } from '../services/labelMerger';
import * as labelService from '../services/labelService';
import { asyncHandler, currentUser, sendSuccess } from '../utils/http';

const readOrderIds = (req: Request): string[] => (req.body as { orderIds: string[] }).orderIds;

export const getMyLabels = asyncHandler(async (req, res) => {
  const data = await labelService.getOrCreateLabels(readOrderIds(req), currentUser(req).userId);
  sendSuccess(res, 'Shipment labels processed successfully', data);
});

export const listCarrierLabels = asyncHandler(async (req, res) => {
  sendSuccess(res, 'Shipment labels fetched successfully', await labelService.listCarrierLabels(readOrderIds(req)));
});

export const mergeLabels = asyncHandler(async (req, res) => {
  const pdf = await mergeLabelFiles((req.body as { urls: string[] }).urls);
  sendSuccess(res, 'PDFs merged successfully', {
    mergedPdfUrl: `data:application/pdf;base64,${pdf.toString('base64')}`,
  });
});
