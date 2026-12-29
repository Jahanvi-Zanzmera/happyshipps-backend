import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import User from '../../models/userModel';

export const updateUserDetails = async (req: Request, res: Response) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    const { userId } = req.params;
    const {
        userName,
        email,
        phoneNumber,
        role,
        isDeleted,
        isActive,
        isVerified,
        credit,
        debit,
    } = req.body;

    try {
        // Check if user exists
        const existingUser = await User.findById(userId);
        if (!existingUser) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
                data: []
            });
        }

        // Check if email is being updated and if it's already in use
        if (email && email !== existingUser.email) {
            const emailExists = await User.findOne({ email, _id: { $ne: userId } });
            if (emailExists) {
                return res.status(400).json({
                    success: false,
                    message: 'Email already in use',
                    data: []
                });
            }
        }

        // Check if phone number is being updated and if it's already in use
        if (phoneNumber && phoneNumber !== existingUser.phoneNumber) {
            const phoneExists = await User.findOne({ phoneNumber, _id: { $ne: userId } });
            if (phoneExists) {
                return res.status(400).json({
                    success: false,
                    message: 'Phone number already in use',
                    data: []
                });
            }
        }

        // If explicitly requested to delete the user, remove from DB instead of updating the flag
        if (isDeleted === true) {
            await User.findByIdAndDelete(userId);
            return res.status(200).json({
                success: true,
                message: 'User deleted successfully',
                data: []
            });
        }

        // Prepare update object with only provided fields
        const updateData: any = {};
        if (userName) updateData.userName = userName;
        if (email) updateData.email = email;
        if (phoneNumber) updateData.phoneNumber = phoneNumber;
        if (role) updateData.role = role;
        if (typeof isDeleted !== 'undefined') updateData.isDeleted = isDeleted;
        if (typeof isActive !== 'undefined') updateData.isActive = isActive;
        if (typeof isVerified !== 'undefined') updateData.isVerified = isVerified;
        if (typeof credit !== 'undefined') updateData.credit = credit;
        if (typeof debit !== 'undefined') updateData.debit = debit;

        // If credit or debit is updated, recompute balance dynamically
        if (typeof credit !== 'undefined' || typeof debit !== 'undefined') {
            const newCredit = typeof credit !== 'undefined' ? Number(credit) : Number(existingUser.credit || 0);
            const newDebit = typeof debit !== 'undefined' ? Number(debit) : Number(existingUser.debit || 0);
            updateData.balance = newCredit - newDebit;
        }

        // Update user
        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: updateData },
            { new: true, runValidators: true }
        ).select('-password -resetPasswordToken -resetPasswordExpires -tokenVersion');

        res.status(200).json({
            success: true,
            message: 'User updated successfully',
            data: updatedUser
        });
    } catch (error: any) {
        console.error('Error updating user:', error);
        res.status(500).json({
            success: false,
            message: error.message || 'Error updating user',
            data: [],
        });
    }
};
