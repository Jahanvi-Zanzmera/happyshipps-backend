import { Request, Response } from 'express';
import { Product } from '../../models/productModel';
import { validationResult } from 'express-validator';

export const updateProductController = async (req: Request, res: Response) => {
    try {
        // Check for validation errors
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                success: false,
                message: 'Invalid input',
                errors: errors.array(),
                data: []
            });
        }

        const { categoryId } = req.params;
        const { category, HSNCode, items = [] } = req.body;

        // Find and update the product
        const updatedProduct = await Product.findByIdAndUpdate(
            categoryId,
            {
                category: category.toUpperCase(),
                HSNCode,
                items
            },
            { new: true } // This option returns the updated document
        );

        if (!updatedProduct) {
            return res.status(404).json({
                success: false,
                message: 'Category not found',
                data: []
            });
        }

        // Convert to plain object and rename _id to id
        const { _id, ...productData } = updatedProduct.toObject();

        return res.status(200).json({
            success: true,
            message: 'Category updated successfully',
            data: { id: _id, ...productData }
        });

    } catch (error) {
        console.error('Error updating Category:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
};