import { Schema, model, Document } from 'mongoose';

export interface IRate {
    id: string;
    provider: string;
    service: string;
    rate: string;
    currency: string;
    estimatedDays: number | null;
    [key: string]: any; // Allow for additional fields
}

export interface IShippingRate extends Document {
    orderId: string;
    rates: {
        [serviceName: string]: IRate[];
    };
    selectedRate: {
        service: string;
        rateId: string;
    } | null;
}

const RateSchema = new Schema({
    id: String,
    provider: String,
    service: String,
    rate: String,
    currency: String,
    estimatedDays: Number,
}, { strict: false, _id: false }); // Allow additional fields

const ShippingRateSchema: Schema = new Schema({
    orderId: {
        type: String,  
        required: true,
        default: null
    },
    rates: {
        type: Schema.Types.Mixed,
        default: {},
    },
    selectedRate: {
        service: String,
        rateId: String,
    },
},
    { timestamps: true, strict: false }); // Allow for flexibility

const ShippingRate = model<IShippingRate>('ShippingRate', ShippingRateSchema);

export default ShippingRate;