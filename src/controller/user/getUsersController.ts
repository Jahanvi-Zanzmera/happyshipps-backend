import { Request, Response } from 'express';
import User from '../../models/userModel';
import Address from '../../models/addressModel';

export const getUsersController = async (req: Request, res: Response) => {
    try {
        const {
            userType,
            page = 1,
            limit = 10,
            sortBy = 'createdAt',
            sortOrder = 'desc',
            userId,
            search,
        } = req.query;

        const query: any = {
            isDeleted: false,
            // isVerified: true,
            role: { $ne: 'ADMIN' }
        };

        if (userType) {
            query.role = userType;
        }

        if (userId) {
            query._id = userId;
        }

        if (search) {
            const searchRegex = new RegExp(search as string, 'i');
            query.$or = [
                { userName: searchRegex },
                { email: searchRegex },
                { phoneNumber: searchRegex },
                { firstName: searchRegex },
                { lastName: searchRegex },
            ];
        }

        const sortOptions: any = {
            [sortBy as string]: sortOrder === 'asc' ? 1 : -1
        };

        const users = await User.find(query)
            .select('-password') // Exclude password field
            .sort(sortOptions)
            .skip((+page - 1) * +limit)
            .limit(+limit)
            .lean(); // Convert to plain JavaScript objects

        const totalUsers = await User.countDocuments(query);

        // Fetch addresses for all users
        const userIds = users.map(user => user._id);
        const addresses = await Address.find({
            userId: { $in: userIds },
            addressType: 'PICKUP',
            isDeleted: false
        })
            .sort({ isPrimary: -1, createdAt: -1 }) // Sort by isPrimary first, then by createdAt
            .lean();

        // Group addresses by userId
        const addressesByUser:any = addresses.reduce((acc:any, addr:any) => {
            if (!acc[addr.userId.toString()]) {
                acc[addr.userId.toString()] = addr;
            }
            return acc;
        }, {});

        const usersWithRenamedId = users.map(user => {
            const { _id, ...rest } = user;
            return {
                id: _id,
                ...rest,
                pickupAddress: addressesByUser[_id.toString()] || null
            };
        });

        res.status(200).json({
            success: true,
            message: 'Users fetched successfully',
            data: {
                users: usersWithRenamedId,
                pageInfo: {
                    total: totalUsers,
                    currentPage: Number(page),
                    size: Number(limit),
                },
            }

        });
    } catch (error) {
        console.error('Error fetching users:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            data: {
                "users": [],
                pageInfo: {
                    total: 0,
                    currentPage: 0,
                    size: 0,
                },

            }


        });
    }
};
