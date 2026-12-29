import { Request, Response } from 'express';
import InvoiceModel from '../../models/invoiceModel';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';

export const markInvoiceAsPaidController = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const userId = (req.user as JwtPayload).userId;
    const { invoiceId } = req.query;

    try {
        // Find the invoice by ID and ensure it belongs to the authenticated user
        const invoice = await InvoiceModel.findOne({ _id: invoiceId, userId }).exec();
        
        if (!invoice) {
            return res.status(404).json({ message: 'Invoice not found' });
        }

        // Update the status to 'paid'
        invoice.status = 'PAID';
        await invoice.save();

        res.status(200).json({
            success: true,
            message: 'Invoice marked as paid',
            data: invoice
        });
    } catch (error) {
        console.error('Error marking invoice as paid:', error);
        res.status(500).json({
            success: false,
            message: 'Error marking invoice as paid',
            error: error
        });
    }
};
