import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import BillingModel from '../../models/billingModels';
import User from '../../models/userModel';

export const markPaidUnpaidUserBills = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array(),
            data: []
        });
    }

    const { userId, billId, amountReceived, amountReceivedDate, paymentMode } = req.body;

    try {
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
                data: []
            });
        }

        // First check if the bill exists and get its current status
        const bill = await BillingModel.findOne({ _id: billId, userId });

        if (!bill) {
            return res.status(404).json({
                success: false,
                message: 'Bill not found',
                data: []
            });
        }

        // Check if bill is already fully paid
        if (bill.status === 'PAID') {
            return res.status(400).json({
                success: false,
                message: 'This bill is already fully paid',
                data: {
                    billStatus: bill.status,
                    paidAmount: bill.paidAmount,
                    payableAmount: bill.payableAmount
                }
            });
        }

        // Find unpaid bills for the user
        const unpaidBills = await BillingModel.find({
            _id: billId,
            userId,
            status: { $in: ['UNPAID', 'PARTIAL_PAID'] }
        })
            .select('-services._id')
            .sort({ dueDate: 1 });

        if (unpaidBills.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No unpaid bills found',
                data: []
            });
        }

        let remainingAmount = amountReceived;
        let updatedBills = [];

        for (const bill of unpaidBills) {
            // Calculate the remaining payable amount for this bill
            const remainingPayable = bill.payableAmount - bill.paidAmount;

            // Prevent overpayment
            if (remainingAmount > remainingPayable) {
                return res.status(400).json({
                    success: false,
                    message: 'Amount received exceeds the remaining payable amount',
                    data: []
                });
            }

            if (remainingAmount >= remainingPayable) {
                // Mark the bill as fully paid
                bill.status = 'PAID';
                bill.amountReceived += remainingAmount;
                bill.paidAmount += remainingAmount;
                bill.pendingAmount = 0;
                remainingAmount = 0;
            } else if (remainingAmount > 0) {
                // Partially pay the bill
                bill.status = 'PARTIAL_PAID';
                bill.amountReceived += remainingAmount;
                bill.paidAmount += remainingAmount;
                bill.pendingAmount = bill.payableAmount - bill.paidAmount;
                remainingAmount = 0;
            }

            // Handle migration from old schemas
            if (!bill.paymentHistory) {
                bill.paymentHistory = [];
            }

            // Add to payment history if we have amount received
            if (amountReceived > 0) {
                // Create payment history entry
                const paymentEntry = {
                    amount: amountReceived,
                    date: amountReceivedDate ? new Date(amountReceivedDate) : new Date(),
                    paymentMode: paymentMode || null
                };

                bill.paymentHistory.push(paymentEntry);
            }

            // Update payment mode if provided
            // if (paymentMode) {
            //     bill.paymentMode = paymentMode;
            // }

            await bill.save();
            updatedBills.push(bill);

            if (remainingAmount === 0) break;
        }

        const totalPaid = amountReceived - remainingAmount;
        const totalPending = unpaidBills.reduce((sum, bill) => sum + (bill.payableAmount - bill.paidAmount), 0);

        res.status(200).json({
            success: true,
            message: 'Bills updated successfully',
            data: {
                bills: unpaidBills.map(bill => {
                    const { _id, ...billWithoutId } = bill.toObject();
                    return {
                        ...billWithoutId,
                        id: _id, // Rename _id to id
                        services: bill.services, // Now services do not have _id
                        paymentHistory: bill.paymentHistory
                    };
                }),
                totalPaid,
                totalPending,
            }
        });
    } catch (error) {
        console.error('Error updating bills:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating bills',
            error: error instanceof Error ? error.message : String(error),
            data: []
        });
    }
};
