import { Schema, model, type Types } from 'mongoose';

export interface UserGroup {
  groupName: string;
  users: Types.ObjectId[];
  pricingSet: { price: number };
  totalOrderCount: number;
  services: string[];
  createdBy: Types.ObjectId;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const pricingSetSchema = new Schema<UserGroup['pricingSet']>({
  price: { type: Number, required: true, min: 0 },
});

const userGroupSchema = new Schema<UserGroup>(
  {
    groupName: { type: String, required: true, trim: true },
    users: [{ type: Schema.Types.ObjectId, ref: 'Users', required: true }],
    pricingSet: { type: pricingSetSchema, required: true },
    totalOrderCount: { type: Number, required: true, min: 0, default: 0 },
    services: [{ type: String, required: true, trim: true }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'Users', required: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true },
);

userGroupSchema.index({ groupName: 'text' });

export const UserGroupModel = model<UserGroup>('UserGroup', userGroupSchema);
