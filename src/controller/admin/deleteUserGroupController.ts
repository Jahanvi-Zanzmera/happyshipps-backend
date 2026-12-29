import { Request, Response } from 'express';
import UserGroupModel from '../../models/userGroupModel';
import { validationResult } from 'express-validator';

export const deleteUserGroupController = async (req: Request, res: Response) => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const { groupId } = req.body;

    try {
        // Find the user group by ID and update the isDeleted flag
        const userGroup = await UserGroupModel.findById(groupId);
        if (!userGroup) {
            return res.status(404).json({ message: 'User group not found' });
        }

        userGroup.isDeleted = true;
        await userGroup.save();

        res.status(200).json({
            success: true,
            message: 'User group marked as deleted',
            data: userGroup
        });
    } catch (error) {
        console.error('Error deleting user group:', error);
        res.status(500).json({
            success: false,
            message: 'Error deleting user group',
            error: error
        });
    }
};
