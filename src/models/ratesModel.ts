import mongoose, { Schema, Document } from 'mongoose';

interface IRateDetail {
    rate: number;
    signatureRate: number;
    estimatedDays: string;
    status: boolean;
    country: string[];
    category: mongoose.Types.ObjectId[];
    currency: string;
}

interface IRate extends Document {
    service: string;
    carrier: string;
    rateDetails: IRateDetail[];
    imageUrl: string;
}

const RateDetailSchema = new Schema({
    rate: {
        type: Number,
        required: true,
        validate: {
            validator: (v: number) => v >= 0,
            message: 'Rate must be a positive number'
        }
    },
    signatureRate: {
        type: Number,
        required: true,
        validate: {
            validator: (v: number) => v >= 0,
            message: 'Signature Rate must be a positive number'
        }
    },
    estimatedDays: {
        type: String,
        required: true,
        default: null
    },
    status: {
        type: Boolean,
        default: true
    },
    country: {
        type: [String],
        required: true
    },
    category: [{
        type: Schema.Types.ObjectId,
        ref: 'Product',
        required: true
    }],
    currency: {
        type: String,
        required: true,
        enum: ['USD', 'INR'],
        default: 'INR'
    }
});

const RateSchema = new Schema({
    service: {
        type: String,
        required: true,
        trim: true
    },
    carrier: {
        type: String,
        required: true,
        trim: true
    },
    rateDetails: [RateDetailSchema],
    imageUrl: {
        type: String,
        required: false
    }
}, {
    timestamps: true
});

export default mongoose.model<IRate>('Rate', RateSchema);