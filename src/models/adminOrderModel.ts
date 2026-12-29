import mongoose, { Schema, Document } from 'mongoose';

export interface IAdminOrder extends Document {
    userId: mongoose.Types.ObjectId;
    orderId: string;
    orderCreatorId?: mongoose.Types.ObjectId;
    orderDate: Date;
    shippingDate?: Date;
    toAddress: string;
    fromAddress: string;
    price: number;
    orderType?: string;
    isDeleted?: boolean;
    shipmentStatus?: string;
    serviceName: string;
    orderData?: any;
    invoiced?: boolean;
    createdAt: Date;
    updatedAt: Date;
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
    orderCreatorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Users',
        required: false,
    },
    orderId: {
        type: String,
        required: true,
        default: null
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
    price: {
        type: Number,
        required: false,
        default: 580,
    },
    orderType: {
        type: String,
        enum: ['ADVANCED', 'SYSTEM', 'MANUAL'],
        default: 'SYSTEM'
    },
    shipmentStatus: {
        type: String,
        enum: ['PENDING', 'READY_TO_PICKUP', 'MANIFEST', 'ORDER_IN_BOUND', 'ORDER_GENERATED', 'ORDER_OUT_BOUND', 'IN_TRANSIT', 'DELIVERED', 'NOT_DELIVERED', 'RETURNED', 'CANCELLED'],
        default: 'ORDER_GENERATED'
    },
    isDeleted: {
        type: Boolean,
        default: false,
    },
    serviceName: {
        type: String,
        default: null
    },
    orderData: {
        type: Schema.Types.Mixed,
        default: () => ({
            shipments: [],
            events: [],
            rates: []
        })
    },
    invoiced: {
        type: Boolean,
        default: false, // Default value is false (uninvoiced)
    },
}, {
    timestamps: true,
});

const AdminOrder = mongoose.model<IAdminOrder>('AdminOrders', OrderSchema);

export default AdminOrder;
