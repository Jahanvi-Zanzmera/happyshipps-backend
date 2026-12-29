import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

const WEBHOOK_SECRET = process.env.EASYPOST_WEBHOOK_SECRET;

export const verifyEasyPostWebhook = (req: Request, res: Response, next: NextFunction) => {
    const signature = req.headers['x-hmac-signature'] as string;
    const body = JSON.stringify(req.body);

    const hmac = crypto.createHmac('sha256', WEBHOOK_SECRET!);
    const digest = hmac.update(body).digest('hex');

    if (signature === digest) {
        next();
    } else {
        res.status(401).send('Invalid signature');
    }
};
