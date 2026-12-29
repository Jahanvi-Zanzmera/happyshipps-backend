import WeightDiscrepancy from "../../models/WeightDiscrepancyModel";
import Order from "../../models/orderModel";
import { Request, Response } from "express";

// task : add new field in order and update price 
export const resolveWeightDiscrepancyController = async (req: Request, res: Response) => {
    try {
        const { orderId } = req.params;
        const { price } = req.body;

        const discrepancy = await WeightDiscrepancy.findOne({ orderId: orderId});
        if (!discrepancy) {
            return res.status(404).json({
                success: false,
                message: "Weight discrepancy not found",
                data: [],
            });
        }

        discrepancy.status = "RESOLVED";
        discrepancy.resolutionDate = new Date();

        await discrepancy.save();

        // Update the corresponding order
        const order = await Order.findById(discrepancy.orderId);
        if (order) {
            order.discrepancyStatus = "RESOLVED";
            order.discrepancyCharge = price
            await order.save();
        }

        const responseData = discrepancy.toObject();
        responseData.id = responseData._id;
        delete responseData._id;

        return res.status(200).json({
            success: true,
            message: "Weight discrepancy resolved successfully",
            data: responseData,
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to resolve weight discrepancy",
            data: [],
            error: error,
        });
    }
}
