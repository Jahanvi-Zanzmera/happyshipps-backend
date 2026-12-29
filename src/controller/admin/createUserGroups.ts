import { Request, Response } from 'express';
import UserGroupModel from '../../models/userGroupModel';
import { validationResult } from 'express-validator';
import { JwtPayload } from 'jsonwebtoken';

// Controller
export const createUserGroupController = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.array() });
    }

    // Check if user is authenticated
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;

    const { groupName, users, pricingSet, services } = req.body;

    try {
        const newUserGroup = new UserGroupModel({
            groupName,
            users,
            pricingSet,
            totalOrderCount: 0, // Initialize with 0
            services,
            createdBy: userId,
        });

        await newUserGroup.save();

        return res.status(201).json({
            success: true,
            message: 'User group created successfully',
            data: newUserGroup,
        });
    } catch (error) {
        console.error('Error creating user group:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error,
        });
    }
};
