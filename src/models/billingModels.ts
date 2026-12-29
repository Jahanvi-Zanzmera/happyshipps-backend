import mongoose, { Schema, Document } from 'mongoose';

export interface PaymentHistory {
    date: Date;
    amount: number;
    paymentMode?: string;
}

export interface IBilling extends Document {
    _id: string;
    userId: mongoose.Types.ObjectId;
    billingPeriod: {
        from: Date;
        to: Date;
    };
    billingDate: Date;
    orders: string[];
    dueDate: Date;
    services: Array<{
        serviceName: string;
        carrier: string;
        totalAmount: number;
        count: number;
        _id: string;
    }>;
    totalAmount: number;
    status: 'UNPAID' | 'PAID' | 'PARTIAL_PAID';
    amountReceived: number;
    payableAmount: number;
    totalFreightCharge: number;
    paidAmount: number;
    pendingAmount?: number;
    paymentHistory: PaymentHistory[];
    pdfUrl?: string;
    createdAt: Date;
    updatedAt: Date;
}

const BillingSchema: Schema = new Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Users',
        required: true,
    },
    _id: {
        type: String,
        required: true,
        default: null
    },
    billingPeriod: {
        from: {
            type: Date,
            required: true,
        },
        to: {
            type: Date,
            required: true,
        },
    },
    billingDate: {
        type: Date,
        default: Date.now,
        required: true,
    },
    dueDate: {
        type: Date,
        required: true,
    },
    services: [{
        serviceName: String,
        carrier: String,
        totalAmount: Number,
        count: Number,
    }],
    orders: {
        type: [String],
        default: []
    },
    totalAmount: {
        type: Number,
        required: true,
        min: 0,
    },
    status: {
        type: String,
        enum: ['UNPAID', 'PAID', 'PARTIAL_PAID'],
        default: 'UNPAID',
    },
    amountReceived: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
    },
    payableAmount: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
    },
    totalFreightCharge: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
    },
    paidAmount: {
        type: Number,
        required: true,
        min: 0,
        default: 0,
    },
    pendingAmount: {
        type: Number,
        required: false,
        min: 0,
        default: 0,
    },
    paymentHistory: [{
        date: {
            type: Date,
            required: true
        },
        amount: {
            type: Number,
            required: true,
            min: 0
        },
        paymentMode: {
            type: String,
            default: null
        }
    }],
    pdfUrl: {
        type: String,
        default: null
    },
}, {
    timestamps: true,
});

const BillingModel = mongoose.model<IBilling>('Billing', BillingSchema);

export default BillingModel;
