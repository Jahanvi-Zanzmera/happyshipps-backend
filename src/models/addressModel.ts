import mongoose, { Schema, Document } from 'mongoose';

export interface IAddress extends Document {
    userId: mongoose.Types.ObjectId;
    isDeleted?: boolean;
    addressType: string;
    isPrimary?:boolean;
    serviceName: string;
    serviceId?: string;
    serviceData?: object;
}

const AddressSchema: Schema = new Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Users',
        required: true,
    },
    isDeleted: {
        type: Boolean,
        default: false,
    },
    isPrimary: {
        type: Boolean,
        default: false,
    },
    addressType: {
        type: String,
        enum: ['DELIVERY', 'PICKUP'],
        default: 'DELIVERY',
        required: true,
    },
    serviceName: {
        type: String,
        enum: ['EASYPOST', 'SHIPPO'],
        default: 'EASYPOST',
        required: true,
    },
    serviceId: { type: String },
    serviceData: { type: Object },
}, {
    timestamps: { createdAt: 'createdAt', updatedAt: 'updatedAt' },
});

const Address = mongoose.model<IAddress>('Address', AddressSchema);

export default Address;
