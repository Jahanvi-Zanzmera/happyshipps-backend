import { Schema, model, type Types } from 'mongoose';

export interface WeightDiscrepancy {
  _id: Types.ObjectId;
  orderId: string;
  expectedWeight: number;
  actualWeight: number;
  discrepancy: number;
  status: 'PENDING' | 'RESOLVED';
  resolutionDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const weightDiscrepancySchema = new Schema<WeightDiscrepancy>(
  {
    orderId: { type: String, required: [true, 'Order ID is required.'], index: true },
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
    discrepancy: { type: Number, default: 0 },
    status: { type: String, enum: ['PENDING', 'RESOLVED'], default: 'PENDING' },
    resolutionDate: { type: Date },
  },
  { timestamps: true },
);

weightDiscrepancySchema.pre('save', function updateDiscrepancy() {
  this.discrepancy = Math.abs(this.expectedWeight - this.actualWeight);
});

export const WeightDiscrepancyModel = model<WeightDiscrepancy>('WeightDiscrepancy', weightDiscrepancySchema);
