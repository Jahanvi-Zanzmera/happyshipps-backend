import express from "express";

// import Endpoints
import { EASYPOST_WEBHOOK, SHIPPO_WEBHOOK } from "./routesEndpoints";

// import Controller
import { easypostWebhookController } from "../controller/webhook/easypostWebhookController";
import { shippoWebhookController } from "../controller/webhook/shippoWebhookController";



const router = express.Router();

router.post(EASYPOST_WEBHOOK, easypostWebhookController);
router.post(SHIPPO_WEBHOOK, shippoWebhookController);

export { router as webhookRoutes }