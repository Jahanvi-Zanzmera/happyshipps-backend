import { Request, Response } from 'express';
import InvoiceModel from '../../models/invoiceModel';
import Order from '../../models/orderModel';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';

// Controller function to retrieve invoices
export const retrieveInvoicesController = async (req: Request, res: Response) => {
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
    const { page = 1, limit = 10, status = 'issued' } = req.query;

    try {
        const queryOptions = {
            skip: (Number(page) - 1) * Number(limit),
            limit: Number(limit),
        };

        // Fetch all orders for the user
        const orders = await Order.find({ userId, isDeleted: false }).exec();

        if (!orders.length) {
            return res.status(404).json({ message: 'No orders found for this user' });
        }

        for (const order of orders) {
            const existingInvoice = await InvoiceModel.findOne({ orderId: order._id }).exec();

            if (!existingInvoice) {
                const newInvoice = new InvoiceModel({
                    invoiceNo: generateInvoiceNo(),
                    invoiceDate: new Date(),
                    orderId: order._id,
                    orderDate: order.orderDate,
                    awbNo: generateAwbNo(),
                    carrier: 'USPS',
                    status: order.invoiced ? 'issued' : 'unpaid',
                    billingWeight: calculateBillingWeight(order),
                    // totalFreightCharge: order.orderData?.weight || calculateBillingWeight(order),
                    userId: userId,
                });

                await newInvoice.save();
            }
        }

        // Prepare the query filter for invoices based on the status parameter
        const filter: any = { userId };
        if (status === 'issued' || status === 'unpaid' || status === 'paid') {
            filter.status = status;
        } else {
            return res.status(400).json({ message: 'Invalid status value' });
        }

        const invoices = await InvoiceModel.find(filter, null, queryOptions).exec();


        res.status(200).json({
            success: true,
            data: invoices
        });
    } catch (error) {
        console.error('Error retrieving invoices:', error);
        res.status(500).json({
            success: false,
            message: 'Error retrieving invoices',
            error: error
        });
    }
};

// Helper functions
const generateInvoiceNo = () => 'INV-' + Date.now();
const generateAwbNo = () => 'AWB-' + Date.now();
const calculateBillingWeight = (order: any) => order.shipments.reduce((totalWeight: number, shipment: any) => totalWeight + (shipment.parcel?.weight || 0), 0);
