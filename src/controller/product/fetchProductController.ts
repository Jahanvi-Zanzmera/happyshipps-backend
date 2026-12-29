import { Request, Response } from 'express';
import { Product } from '../../models/productModel';
import { validationResult } from 'express-validator';
import mongoose from 'mongoose';

export const fetchProductController = async (req: Request, res: Response) => {
    try {
        const productId = req.params.id;

        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({
                success: false,
                errors: errors.array(),
                data: []
            });
        }

        if (productId) {
            // Fetch specific product by ID
            if (!mongoose.Types.ObjectId.isValid(productId)) {
                return res.status(400).json({
                    success: false,
                    message: 'Invalid product ID',
                    data: []
                });
            }

            const product = await Product.findById(productId);
            if (!product) {
                return res.status(404).json({
                    success: false,
                    message: 'Product not found',
                    data: []
                });
            }

            const transformedProduct = {
                id: product._id,
                ...product.toObject(),
                _id: undefined
            };

            return res.status(200).json({
                success: true,
                message: 'Product fetched successfully',
                data: transformedProduct
            });
        } else {
            // Fetch all products as a simple list
            const products = await Product.find({}).sort({ createdAt: -1 });
            
            const transformedProducts = products.map(product => ({
                id: product._id,
                ...product.toObject(),
                _id: undefined
            }));

            return res.status(200).json({
                success: true,
                message: 'Products fetched successfully',
                data: transformedProducts
            });
        }
    } catch (error) {
        console.error('Error fetching product(s):', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
}