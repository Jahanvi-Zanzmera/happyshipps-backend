import { Request, Response } from 'express';
import { Product } from '../../models/productModel';
import mongoose from 'mongoose';

export const deleteProductController = async (req: Request, res: Response) => {
    try {
        const { ids } = req.body;

        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Please provide an array of Category IDs',
                data: []
            });
        }

        // Validate all IDs are valid MongoDB ObjectIDs
        const invalidIds = ids.filter(id => !mongoose.Types.ObjectId.isValid(id));
        if (invalidIds.length > 0) {
            return res.status(400).json({
                success: false,
                message: 'Invalid Category ID(s) provided',
                data: invalidIds
            });
        }

        // Delete multiple products
        const result = await Product.deleteMany({ _id: { $in: ids } });

        if (result.deletedCount === 0) {
            return res.status(404).json({
                success: false,
                message: 'No Category found to delete',
                data: []
            });
        }

        return res.status(200).json({
            success: true,
            message: `Successfully deleted ${result.deletedCount} Category(s)`,
            data: []
        });

    } catch (error) {
        console.error('Error deleting products:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: []
        });
    }
};