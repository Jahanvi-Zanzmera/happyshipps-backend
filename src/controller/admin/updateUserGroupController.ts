import { Request, Response } from 'express';
import UserGroupModel from '../../models/userGroupModel';
import { validationResult } from 'express-validator';

export const updateUserGroupController = async (req: Request, res: Response) => {
    try {

        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ success: false, message: 'Validation failed', errors: errors.array() });
        }

        const { groupId, groupName, users, pricingSet, totalOrderCount, services } = req.body;

        // Find the user group by ID
        const userGroup = await UserGroupModel.findById(groupId);
        if (!userGroup) {
            return res.status(404).json({ success: false, message: 'User group not found' });
        }

        // Update the group with provided values if they exist in the request
        if (groupName) userGroup.groupName = groupName;
        if (users) userGroup.users = users;
        if (pricingSet) userGroup.pricingSet = pricingSet;
        if (totalOrderCount !== undefined) userGroup.totalOrderCount = totalOrderCount;
        if (services) userGroup.services = services;

        // Save the updated group to the database
        await userGroup.save();

        res.status(200).json({
            success: true,
            message: 'User group updated successfully',
            data: userGroup,
        });
    } catch (error) {
        console.error('Error updating user group:', error);
        res.status(500).json({
            success: false,
            message: 'Error updating user group',
            error: error,
        });
    }
};
