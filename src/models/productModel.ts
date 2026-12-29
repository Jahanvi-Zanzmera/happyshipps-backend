import mongoose, { Schema, Document } from 'mongoose';

// Define interfaces for better type safety
interface IProduct extends Document {
    category: string;
    HSNCode: string;
    items: string[];
    createdAt?: Date;
    updatedAt?: Date;
}

const productSchema = new Schema<IProduct>({
    category: {
        type: String,
        required: true,
    },
    HSNCode: {
        type: String,
        required: true
    },
    items: [String]
},
{ timestamps: true }
);

// Create and export the Product model
export const Product = mongoose.model<IProduct>('Product', productSchema);