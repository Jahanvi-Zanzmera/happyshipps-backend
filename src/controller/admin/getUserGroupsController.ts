import { Request, Response } from 'express';
import UserGroupModel from '../../models/userGroupModel'; // Adjust the path as necessary
import { validationResult } from 'express-validator';

export const getUserGroupsController = async (req: Request, res: Response) => {
    // Validate input
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Invalid input',
            errors: errors.array()
        });
    }

    const { 
        page = 1, 
        limit = 10, 
        search = '', 
        isDeleted = false, 
        userId = '', 
        groupId = '', // For fetching a specific group by ID
        minPrice = 0,
        maxPrice = '',
        minOrderCount = 0,
        maxOrderCount = '',
        service = '',
    } = req.query;

    try {
        const filter: any = { isDeleted: false }; // Exclude deleted groups by default

        // Full-text search on name and other relevant fields
        if (search) {
            filter.$text = { $search: search };
        }

        // Fetch by specific user ID
        if (userId) {
            const userGroups = await UserGroupModel.find({ users: userId, isDeleted: false }).exec();
            return res.status(200).json({
                success: true,
                data: userGroups,
                total: userGroups.length
            });
        }

        // Fetch by specific group ID
        if (groupId) {
            const group = await UserGroupModel.findOne({ _id: groupId, isDeleted: false }).exec();
            if (!group) {
                return res.status(404).json({ message: 'Group not found' });
            }
            return res.status(200).json({
                success: true,
                data: group
            });
        }

        // Additional filters
        if (service) {
            filter['pricingSet.service'] = service; // Assuming service is part of the pricingSet
        }

        if (minPrice || maxPrice) {
            filter['pricingSet.price'] = { $gte: Number(minPrice), $lte: Number(maxPrice) };
        }

        if (minOrderCount || maxOrderCount) {
            filter.totalOrderCount = { $gte: Number(minOrderCount), $lte: Number(maxOrderCount) };
        }

        const options = {
            skip: (Number(page) - 1) * Number(limit),
            limit: Number(limit),
            sort: { createdAt: -1 } // Sort by creation date, descending
        };

        const [userGroups, totalCount] = await Promise.all([
            UserGroupModel.find(filter, null, options).exec(),
            UserGroupModel.countDocuments(filter).exec()
        ]);

        res.status(200).json({
            success: true,
            data: userGroups,
            total: totalCount,
            page: Number(page),
            limit: Number(limit)
        });
    } catch (error) {
        console.error('Error retrieving user groups:', error);
        res.status(500).json({
            success: false,
            message: 'Error retrieving user groups',
            error: error
        });
    }
};
