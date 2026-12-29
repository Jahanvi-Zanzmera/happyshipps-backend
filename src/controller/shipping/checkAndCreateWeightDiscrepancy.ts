import { Request, Response } from 'express';
import mongoose, { ClientSession } from 'mongoose';
import { validationResult } from 'express-validator';
import WeightDiscrepancy, { IWeightDiscrepancy } from '../../models/WeightDiscrepancyModel';
import Order from '../../models/orderModel';

// Function to handle weight discrepancy creation or update and order update
const createOrUpdateWeightDiscrepancy = async (
    orderId: string,
    expectedWeight: number,
    actualWeight: number,
    session: ClientSession
): Promise<IWeightDiscrepancy> => {
    const existingDiscrepancy = await WeightDiscrepancy.findOne({ orderId }).session(session);

    if (existingDiscrepancy) {
        // Update existing discrepancy
        existingDiscrepancy.expectedWeight = expectedWeight;
        existingDiscrepancy.actualWeight = actualWeight;
        existingDiscrepancy.status = 'PENDING';
        await existingDiscrepancy.save({ session });
        return existingDiscrepancy;
    } else {
        // Create new discrepancy
        const discrepancyData = {
            orderId,
            expectedWeight,
            actualWeight,
            status: 'PENDING',
        };
        const weightDiscrepancy = new WeightDiscrepancy(discrepancyData);
        await weightDiscrepancy.save({ session });
        return weightDiscrepancy;
    }
};

// task : 
// update order's discrepancyStatus to pending for order 
// Main controller to check and create weight discrepancy
export const checkAndCreateWeightDiscrepancy = async (req: Request, res: Response): Promise<void> => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        res.status(400).json({
            success: false,
            message: "Validation failed",
            errors: errors.array(),
            data: []
        });
        return;
    }

    const orderId = req.params.orderId;
    const { appliedWeight, dimension } = req.body;

    // Check if the user is authenticated
    if (!req.user) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
    }

    // Validate dimension object
    if (!dimension || typeof dimension.length !== 'number' || typeof dimension.width !== 'number' || typeof dimension.height !== 'number') {
        res.status(400).json({
            success: false,
            message: 'Invalid dimension values.',
            data: []
        });
        return;
    }

    // Calculate dimensional weight using the formula (Length * Width * Height) / 5000
    const dimensionalWeight = (dimension.length * dimension.width * dimension.height) / 5000;

    let session: ClientSession | null = null;

    try {
        // Start a session for the transaction
        session = await mongoose.startSession();
        session.startTransaction();

        // Check if the orderId is valid
        if (!orderId) {
            res.status(400).json({
                success: false,
                message: 'order ID is required',
                data: []
            });
            return;
        }

        // Check if the weights are valid numbers
        if (isNaN(appliedWeight) || isNaN(dimensionalWeight)) {
            res.status(400).json({
                success: false,
                message: 'Invalid weight values.',
                data: []
            });
            return;
        }

        // Check if a weight discrepancy exists and handle it
        if (appliedWeight !== dimensionalWeight) {
            const discrepancy = await createOrUpdateWeightDiscrepancy(orderId, appliedWeight, dimensionalWeight, session);

            // Update the order's discrepancyStatus
            const updatedOrder = await Order.findByIdAndUpdate(
                orderId,
                { discrepancyStatus: 'PENDING' },
                { session, new: true }
            );

            if (!updatedOrder) {
                throw new Error('Order not found or not updated');
            }

            await session.commitTransaction();
            res.status(201).json({
                success: true,
                message: `Weight discrepancy ${discrepancy.isNew ? 'created' : 'updated'}: Expected Weight: ${appliedWeight}kg, Actual Weight: ${dimensionalWeight}kg.`,
                data: {
                    orderId,
                    expectedWeight: appliedWeight,
                    actualWeight: dimensionalWeight,
                    discrepancyStatus: updatedOrder.discrepancyStatus
                },
            });
            return;
        }

        // Commit the transaction when no discrepancy
        await session.commitTransaction();
        res.status(200).json({
            success: true,
            message: 'No weight discrepancy found. Shipping weights are consistent.',
            data: []
        });
    } catch (error) {
        // Rollback the transaction on error
        if (session) await session.abortTransaction();

        console.error('Error handling weight discrepancy:', error);
        res.status(500).json({
            success: false,
            message: 'Error handling weight discrepancy.',
            error: error instanceof Error ? error.message : 'An unknown error occurred.',
            data: []
        });
    } finally {
        // End the session
        if (session) session.endSession();
    }
};
