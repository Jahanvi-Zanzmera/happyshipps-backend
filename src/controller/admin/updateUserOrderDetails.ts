import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import Order from '../../models/orderModel';
import AdminOrder from '../../models/adminOrderModel';
import BillingModel from '../../models/billingModels';


interface OrderData {
    orderId: string;
    packageDimension?: {
        length?: number;
        width?: number;
        height?: number;
        weight?: number;
    };
    shipments?: {
        items?: string[];
        category?: string;
        quantity?: number;
        price?: number;
        SKU?: string;
        HSNCode?: string;
        weight?: number;
    };
    price?: number;
    billableWeight?: number;
    invoiced?:boolean;
}

export const updateUserOrderDetails = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    try {
        const { orderId, ...updateData }: OrderData = req.body;

        if (!orderId) {
            return res.status(400).json({
                success: false,
                message: 'Order ID is required',
                data: []
            });
        }

        // Create an update object with only the provided fields
        const updateFields: Partial<OrderData> = {};
        let shouldUpdateInvoiced = false;
        
        if (updateData.price !== undefined) {
            updateFields.price = updateData.price;
            shouldUpdateInvoiced = true;
        }
        
        if (updateData.packageDimension) {
            updateFields.packageDimension = {};
            Object.entries(updateData.packageDimension).forEach(([key, value]) => {
                if (value !== undefined) {
                    updateFields.packageDimension![key as keyof typeof updateData.packageDimension] = value;
                    
                    // Update billableWeight when package weight is updated
                    if (key === 'weight') {
                        updateFields.billableWeight = value;
                        shouldUpdateInvoiced = true;
                    }
                }
            });
        }

        const existingOrder:any = await Order.findById(orderId);
        if (shouldUpdateInvoiced) {
            updateFields.invoiced = false;

            // Adjust the existing bill to remove the old price
            await BillingModel.updateMany(
                { orders: orderId },
                {
                    $pull: { orders: orderId },
                    $inc: {
                        totalAmount: -existingOrder.price,
                        payableAmount: -(existingOrder.price + (existingOrder.discrepancyCharge || 0) + (existingOrder.signatureCharge || 0)),
                        pendingAmount: -(existingOrder.price + (existingOrder.discrepancyCharge || 0) + (existingOrder.signatureCharge || 0))
                    }
                }
            );

            // Update the corresponding admin order
            await AdminOrder.findOneAndUpdate(
                { orderId: orderId },
                { invoiced: false }
            );
        }

        if (updateData.shipments) {
            // Find the existing order first
            const existingOrder = await Order.findById(orderId);
            if (existingOrder) {
                // Merge existing shipments with new shipments data
                updateFields.shipments = {
                    ...existingOrder.shipments,
                    ...updateData.shipments
                };
            } else {
                updateFields.shipments = updateData.shipments;
            }
        }

        const updatedOrder = await Order.findOneAndUpdate(
            { _id: orderId },
            { $set: updateFields },
            { new: true, runValidators: true }
        );

        if (!updatedOrder) {
            return res.status(404).json({
                success: false,
                message: 'Order not found',
                data: []
            });
        }

        const { _id, ...orderData } = updatedOrder.toObject();
        res.status(200).json({
            success: true,
            message: 'Order updated successfully',
            data: { id: _id, ...orderData }
        });

    } catch (error) {
        console.error('Error updating order details:', error);
        res.status(500).json({
            success: false,
            message: 'An error occurred while updating order details',
            error: error instanceof Error ? error.message : 'Unknown error',
            data: []
        });
    }
};