import type { AddressType } from '../constants/statuses';
import * as addressService from '../services/addressService';
import type { PostalAddress } from '../types/address';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';

interface AddressBody {
  address: PostalAddress;
  addressType: AddressType;
}

export const createAddress = asyncHandler(async (req, res) => {
  const { address, addressType } = req.body as AddressBody;
  const data = await addressService.createAddress(currentUser(req).userId, address, addressType);
  sendSuccess(res, 'Address created successfully', data, 201);
});

export const updateAddress = asyncHandler(async (req, res) => {
  const { address } = req.body as AddressBody;
  const data = await addressService.updateAddress(currentUser(req).userId, req.params.addressId, address);
  sendSuccess(res, 'Address updated successfully', data);
});

export const deleteAddress = asyncHandler(async (req, res) => {
  await addressService.deleteAddress(currentUser(req).userId, req.params.addressId);
  sendSuccess(res, 'address deleted successfully');
});

export const getAddresses = asyncHandler(async (req, res) => {
  const { userId } = currentUser(req);
  if (req.params.addressId) {
    sendSuccess(res, 'Address fetched successfully', await addressService.getAddress(userId, req.params.addressId));
    return;
  }
  const addressType = (queryString(req.query.addressType) ?? 'PICKUP') as AddressType;
  sendSuccess(res, 'Addresses fetched successfully', await addressService.listAddresses(userId, addressType));
});

export const setPrimaryAddress = asyncHandler(async (req, res) => {
  const { addressId } = req.body as { addressId: string };
  await addressService.setPrimaryAddress(currentUser(req).userId, addressId);
  sendSuccess(res, 'Primary address set successfully');
});

export const verifyAddress = asyncHandler(async (req, res) => {
  const { serviceId, address, orderId } = req.body as AddressBody & { serviceId: string; orderId?: string };
  const data = await addressService.verifyAddress(serviceId, address, orderId);
  sendSuccess(res, 'Address verified and updated successfully', data);
});
