import type { EasyPostEvent, ShippoEvent } from '../domain/shipping/shipping.types';
import { applyEasyPostEvent, applyShippoEvent } from '../domain/shipping/trackingEvents';
import { asyncHandler } from '../utils/http';

const RECEIVED = 'Webhook received';

export const receiveEasyPostEvent = asyncHandler(async (req, res) => {
  await applyEasyPostEvent(req.body as EasyPostEvent);
  res.status(200).send(RECEIVED);
});

export const receiveShippoEvent = asyncHandler(async (req, res) => {
  await applyShippoEvent(req.body as ShippoEvent);
  res.status(200).send(RECEIVED);
});
