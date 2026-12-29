import mongoose, { Schema, Document } from 'mongoose';

export interface IOrder extends Document {
    userId: mongoose.Types.ObjectId;
    orderDate: Date;
    shippingDate?: Date;
    price: number;
    toAddress: string;
    fromAddress: string;
    note?: string;
    shipments: {
        items: string[];
        category: string;
        quantity: number;
        price: number;
        SKU: string;
        HSNCode: string;
        weight: number;
    };
    packageDimension: {
        length: number;
        width: number;
        height: number;
        weight: number;
    },
    shipmentId?: string;
    shipmentStatus?: string;
    discrepancyCharge?: number;
    pickupStatus?: string;
    trackingNumber?: string;
    isDeleted: boolean;
    serviceName: string;
    labelUrl?: string;
    invoiced?: boolean;
    isSignature?: boolean;
    signatureCharge?: number;
    discrepancyStatus?: 'NO_DISCREPANCY' | 'PENDING' | 'RESOLVED';
    billableWeight?: number;
    consignee?: string;
}

const OrderSchema: Schema = new Schema({
    _id: {
        type: String,
        required: true,
        default: null
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Users',
        required: true,
    },
    toAddress: {
        type: String,
        required: false,
        default: null
    },
    fromAddress: {
        type: String,
        required: false,
        default: null
    },
    note: {
        type: String,
        required: false,
        default: null,
    },
    orderDate: {
        type: Date,
        default: Date.now,
        required: false,
    },
    shippingDate: {
        type: Date,
        default: null,
        required: false,
    },
    price: {
        type: Number,
        required: false,
        default: 0,
    },
    shipments: {
        items: [{ type: String, required: false }],
        category: { type: String, required: false },
        quantity: { type: Number, required: false },
        price: { type: Number, required: false },
        SKU: { type: String, required: false },
        HSNCode: { type: String, required: false },
        weight: { type: Number, required: false },
    },
    packageDimension: {
        length: { type: Number, required: false, default: 0 },
        width: { type: Number, required: false, default: 0 },
        height: { type: Number, required: false, default: 0 },
        weight: { type: Number, required: false, default: 0 },
    },
    shipmentId: {
        type: String,
        required: false,
        default: null,
    },

    shipmentStatus: {
        type: String,
        enum: ['PENDING', 'READY_TO_PICKUP', 'MANIFEST', 'ORDER_IN_BOUND', 'ORDER_GENERATED', 'ORDER_OUT_BOUND', 'IN_TRANSIT', 'DELIVERED', 'NOT_DELIVERED', 'RETURNED', 'CANCELLED'],
        default: 'PENDING'
    },
    discrepancyCharge: {
        type: Number,
        required: false,
        default: 0,
    },
    pickupStatus: {
        type: String,
        enum: ['PENDING', 'OUT_OF_PICKUP', 'PICKUP_RESHEDULED', 'PICKUP_SCHEDULE', 'PICKUP', 'PICKUP_ERROR', 'PICKUP_CANCEL', 'PICKUP_FAIL', 'PICKUP_DONE'],
        default: 'PENDING'
    },
    trackingNumber: {
        type: String,
        default: null,
    },
    isDeleted: {
        type: Boolean,
        default: false,
    },
    serviceName: {
        type: String,
        default: null
    },
    labelUrl: {
        type: String,
        default: null,
    },
    invoiced: {
        type: Boolean,
        default: false, // Default value is false (uninvoiced)
    },
    isSignature: {
        type: Boolean,
        default: false, 
    },
    signatureCharge: {
        type: Number,
        required: false,
        default: 0,
    },
    discrepancyStatus: {
        type: String,
        enum: ['NO_DISCREPANCY', 'PENDING', 'RESOLVED'],
        default: 'NO_DISCREPANCY', // Default value is 'NO_DISCREPANCY'
    },
    billableWeight: {
        type: Number,
        required: [true, 'billable weight is required.'],
        min: [0, 'billable weight cannot be negative.'],
    },
    consignee: {
        type: String,
        default: null,
    },
}, {
    timestamps: true,
});

const Order = mongoose.model<IOrder>('Orders', OrderSchema);

export default Order;
