import mongoose, { Document, Schema } from 'mongoose';

// TypeScript Interface for Weight Discrepancy
export interface IWeightDiscrepancy extends Document {
    orderId: string;
    expectedWeight: number;
    actualWeight: number;
    discrepancy: number;
    status: 'PENDING' | 'RESOLVED';
    resolutionDate?: Date;
}

// Mongoose Schema for Weight Discrepancy
const WeightDiscrepancySchema: Schema<IWeightDiscrepancy> = new Schema(
    {
        orderId: {
            type: String,
            required: [true, 'Order ID is required.'],
        },
        expectedWeight: {
            type: Number,
            required: [true, 'Expected weight is required.'],
            min: [0, 'Expected weight cannot be negative.'],
        },
        actualWeight: {
            type: Number,
            required: [true, 'Actual weight is required.'],
            min: [0, 'Actual weight cannot be negative.'],
        },
        discrepancy: {
            type: Number,
            default: function (this: IWeightDiscrepancy) {
                // Automatically calculate the discrepancy
                return Math.abs(this.expectedWeight - this.actualWeight);
            },
        },
        status: {
            type: String,
            enum: ['PENDING', 'RESOLVED'],
            default: 'PENDING',
        },
        resolutionDate: {
            type: Date,
        }
    },
    {
        timestamps: true,
    }
);

const WeightDiscrepancy = mongoose.model<IWeightDiscrepancy>('WeightDiscrepancy', WeightDiscrepancySchema);

export default WeightDiscrepancy;
