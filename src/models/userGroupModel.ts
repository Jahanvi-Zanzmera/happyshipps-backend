import mongoose, { Schema, Document } from 'mongoose';

interface IPricingSet {
    price: number; // Store the price
}

interface IUserGroup extends Document {
    groupName: string;
    users: mongoose.Types.ObjectId[]; // Array of user IDs who are members of this group
    pricingSet: IPricingSet; // Store pricing details
    totalOrderCount: number;
    services: string[]; // Array of services associated with this group
    createdBy: mongoose.Types.ObjectId; // Admin or user who created this group
    isDeleted?: boolean;
}

const PricingSetSchema: Schema = new Schema({
    price: {
        type: Number,
        required: true,
        min: 0,
    },
});

const UserGroupSchema: Schema<IUserGroup> = new Schema(
    {
        groupName: {
            type: String,
            required: true,
            trim: true,
        },
        users: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: 'User',
                required: true,
            },
        ],
        pricingSet: {
            type: PricingSetSchema,
            required: true,
        },
        totalOrderCount: {
            type: Number,
            required: true,
            min: 0,
            default: 0,
        },
        services: [
            {
                type: String,
                required: true,
                trim: true,
            },
        ],
        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        isDeleted: {
            type: Boolean,
            default: false,
        },
    },
    {
        timestamps: true,
    }
);

// Create a text index for full-text search
UserGroupSchema.index({ groupName: 'text' });
const UserGroupModel = mongoose.model<IUserGroup>('UserGroup', UserGroupSchema);

export default UserGroupModel;
