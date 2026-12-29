import { Request, Response } from 'express';
import { Product } from '../../models/productModel';
import { validationResult } from 'express-validator';

export const createProductController = async (req: Request, res: Response) => {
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

        // Extract product data from request body
        const { category, HSNCode, items = [] } = req.body;

        // Create a new product
        const newProduct = new Product({
            category: category.toUpperCase(),
            HSNCode,
            items
        });

        // Validate the product
        const validationError = newProduct.validateSync();
        if (validationError) {
            return res.status(400).json({
                success: false,
                message: 'Validation error',
                errors: validationError.errors,
                data: []
            });
        }

        // Save the product to the database
        const savedProduct = await newProduct.save();

        // Convert to plain object and rename _id to id
        const { _id, ...productData } = savedProduct.toObject();

        // Return the saved product
        return res.status(201).json({
            success: true,
            message: 'Product category with items created successfully',
            data: { id: _id, ...productData }
        });
    } catch (error) {
        console.error('Error creating product:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
}

