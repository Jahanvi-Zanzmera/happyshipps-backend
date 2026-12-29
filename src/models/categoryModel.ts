import { Schema, model, type Types } from 'mongoose';

/** A product category with its customs code. The collection keeps its original name, `products`. */
export interface Category {
  _id: Types.ObjectId;
  category: string;
  HSNCode: string;
  items: string[];
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<Category>(
  {
    category: { type: String, required: true },
    HSNCode: { type: String, required: true },
    items: [String],
  },
  { timestamps: true },
);

export const CategoryModel = model<Category>('Product', categorySchema);
