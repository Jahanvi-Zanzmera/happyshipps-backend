import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import User from '../../models/userModel';

// Function to update user role
export const checkUserRoles = async (req: Request, res: Response) => {
    
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ errors: errors.array() });
    }

    const { id, role } = req.body;

    // Validate role
    if (!['admin', 'user', 'aggregator', 'deliveryMan'].includes(role)) {
        return res.status(400).json({ message: 'Invalid role' });
    }

    try {
        // Find and update the user role
        const user = await User.findByIdAndUpdate(id, { role }, { new: true });
        if (!user) {
            return res.status(404).json({ message: 'User not found' });
        }
        res.status(200).json({ success: true, data: user });
    } catch (error) {
        console.error('Error updating user role:', error);
        res.status(500).json({ success: false, message: 'Internal server error' });
    }
};

