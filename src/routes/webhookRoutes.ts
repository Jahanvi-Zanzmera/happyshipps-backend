import { Router } from 'express';
import * as webhooks from '../controllers/webhookController';
import { verifyEasyPostSignature, verifyShippoToken } from '../middleware/verifyWebhook';

export const webhookRoutes = Router();

webhookRoutes.post('/easypost', verifyEasyPostSignature, webhooks.receiveEasyPostEvent);
webhookRoutes.post('/shippo', verifyShippoToken, webhooks.receiveShippoEvent);
