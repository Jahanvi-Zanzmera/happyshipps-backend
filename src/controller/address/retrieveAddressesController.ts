import { Request, Response } from 'express';
import Address from '../../models/addressModel';
import { JwtPayload } from 'jsonwebtoken';

interface ServiceData {
    carrier_facility?: any;
    federal_tax_id?: any;
    state_tax_id?: any;
    verifications?: any;
    [key: string]: any;
}

const cleanAddress = (address: any) => {
    if (address && address.serviceData) {
        const serviceData = address.serviceData as ServiceData;
        delete serviceData.carrier_facility;
        delete serviceData.federal_tax_id;
        delete serviceData.state_tax_id;
        delete serviceData.verifications;
    }
    // Rename _id to id
    if (address && address._id) {
        address.id = address._id.toString();
        delete address._id;
    }
    return address;
};


export const retrieveAddressesController = async (req: Request, res: Response) => {
    // Check if user is authenticated
    if (!req.user) {
        return res.status(401).json({ message: 'Unauthorized' });
    }

    const userId = (req.user as JwtPayload).userId;
    const { addressId } = req.params;
    const {addressType } = req.query;

    try {
        if (addressId) {
            // Fetch a specific address
            const address = await Address.findOne({ _id: addressId, userId, isDeleted: false }).lean();

            if (!address) {
                return res.status(404).json({
                    success: false,
                    message: 'Address not found',
                    data: []
                });
            }

            // Clean the fetched address
            const cleanedAddress = cleanAddress(address);

            return res.status(200).json({
                success: true,
                message: 'Address fetched successfully',
                data: cleanedAddress
            });
        }

        // Set default address type to PICKUP if not provided
        const addressTypeStr = typeof addressType === 'string' ? addressType : 'PICKUP';

        // Validate `addressType`
        const validAddressTypes = ['DELIVERY', 'PICKUP'];
        if (!validAddressTypes.includes(addressTypeStr.toUpperCase())) {
            return res.status(400).json({ message: 'Invalid address type' });
        }

        // Define query based on `addressType`
        const addressQuery: any = { userId, isDeleted: false, addressType: addressTypeStr.toUpperCase() };

        // Calculate skip value for pagination

        // Fetch addresses based on the query
        const addresses = await Address.find(addressQuery, null).lean();

        if (addresses.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'No addresses found',
                data: []
            });
        }

        // Clean the fetched addresses
        const cleanedAddresses = addresses.map(cleanAddress);

        res.status(200).json({
            success: true,
            message: 'Addresses fetched successfully',
            data: cleanedAddresses
            
        });
    } catch (error) {
        console.error('Error retrieving addresses:', error);
        res.status(500).json({
            success: false,
            message: 'Error retrieving addresses',
            data: []
        });
    }
};
