import { Request, Response } from 'express';
import Address from '../../models/addressModel';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';


export const deleteAddressController = async (req: Request, res: Response) => {
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({ message: errors.array()[0].msg });
    }

    const userId = (req.user as JwtPayload).userId;
    const { addressId } = req.params;;

    try {
        // Fetch the delivery address
        const selectedAddress = await Address.findOne({ _id: addressId, isDeleted: false });

        if (!selectedAddress) {
            return res.status(404).json({ message: 'address not found' });
        }

        //  delete the address by setting `isDeleted` to true
        selectedAddress.isDeleted = true;
        await selectedAddress.save();

        res.status(200).json({
            success: true,
            message: 'address deleted successfully',
            data: []
        });
    } catch (error) {
        console.error('Error deleting address:', error);
        res.status(500).json({
            success: false,
            message: 'Error deleting address',
            data: []
        });
    }
};
