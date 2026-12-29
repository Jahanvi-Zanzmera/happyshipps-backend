import mongoose, { Document, Schema } from 'mongoose';

interface IWebhookEvent extends Document {
    eventType: string;
    payload: any;
    receivedAt: Date;
}

const WebhookEventSchema: Schema = new Schema({
    eventType: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    receivedAt: { type: Date, default: Date.now }
});

export default mongoose.model<IWebhookEvent>('WebhookEvent', WebhookEventSchema);
