import mongoose, { Schema, Document } from 'mongoose';

// Interface for Invoice Document
export interface IInvoice extends Document {
    invoiceNo: string;
    invoiceDate: Date;
    orderId: mongoose.Types.ObjectId; // Reference to the Order model
    orderDate: Date;
    awbNo: string;
    carrier: string;
    status: 'ISSUED' | 'PAID' | 'UNPAID'; 
    billingWeight: number;
    totalFreightCharge: number;
    userId: mongoose.Types.ObjectId; // Reference to the User model
}

// Define the schema
const InvoiceSchema: Schema = new Schema({
    invoiceNo: {
        type: String,
        required: true,
        unique: true, // Ensure that each invoice number is unique
        trim: true,
    },
    invoiceDate: {
        type: Date,
        required: true,
    },
    orderId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order', // Reference to the Order model
        required: true,
    },
    orderDate: {
        type: Date,
        required: true,
    },
    awbNo: {
        type: String,
        required: true,
        trim: true,
    },
    carrier: {
        type: String,
        required: true,
        trim: true,
    },
    status: {
        type: String,
        enum: ['ISSUED', 'PAID', 'UNPAID'], // Status options for the invoice
        required: true,
    },
    billingWeight: {
        type: Number,
        required: true,
        min: 0, // Weight cannot be negative
    },
    totalFreightCharge: {
        type: Number,
        required: true,
        min: 0, // Charge cannot be negative
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User', // Reference to the User model
        required: true,
    },
}, {
    timestamps: true, // Automatically manage createdAt and updatedAt fields
});

// Create and export the model
const InvoiceModel = mongoose.model<IInvoice>('Invoice', InvoiceSchema);

export default InvoiceModel;
