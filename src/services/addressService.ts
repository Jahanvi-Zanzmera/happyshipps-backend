import type { AddressType } from '../constants/statuses';
import * as easypost from '../integrations/easypost';
import { AddressModel, type Address } from '../models/addressModel';
import { OrderModel } from '../models/orderModel';
import type { PostalAddress, ProviderAddress } from '../types/address';
import { AppError, notFound } from '../utils/appError';
import { renameId } from '../utils/documents';
import { runInTransaction } from '../utils/transaction';

const CHECKS = [
  { type: 'zip4', label: 'ZIP code issues' },
  { type: 'delivery', label: 'Delivery issues' },
];
/** Provider fields that clients do not need. */
const INTERNAL_FIELDS = ['carrier_facility', 'federal_tax_id', 'state_tax_id', 'verifications'];

/** Keeps only postal fields, so nothing else a client sends reaches the provider. */
export const toPostalAddress = (input: PostalAddress): PostalAddress => {
  const { name, company, street1, street2, city, state, zip, country, phone, email } = input;
  return { name, company, street1, street2, city, state, zip, country, phone, email };
};

const assertVerified = ({ verifications }: ProviderAddress): void => {
  const failures = CHECKS.flatMap(({ type, label }) => {
    const result = verifications?.[type];
    if (!result || result.success) return [];
    return [{ type, label, messages: (result.errors ?? []).map(({ message }) => message) }];
  });
  if (failures.length === 0) return;
  const summary = failures.map(({ label, messages }) => `${label}: ${messages.join(', ')}.`).join(' ');
  throw new AppError(400, `Address verification failed: ${summary}`, {
    errors: Object.fromEntries(failures.map(({ type, messages }) => [type, messages])),
  });
};

export const createVerifiedAddress = async (
  input: PostalAddress,
  options?: { verify: boolean },
): Promise<ProviderAddress> => {
  const address = await easypost.createAddress(toPostalAddress(input), options);
  assertVerified(address);
  return address;
};

const withoutInternalFields = (address: Address) => ({
  ...renameId(address),
  serviceData:
    address.serviceData &&
    Object.fromEntries(Object.entries(address.serviceData).filter(([key]) => !INTERNAL_FIELDS.includes(key))),
});

export const createAddress = async (userId: string, input: PostalAddress, addressType: AddressType) => {
  const hasPickupAddress = await AddressModel.exists({ userId, addressType: 'PICKUP', isDeleted: false });
  const providerAddress = await createVerifiedAddress(input);
  const address = await AddressModel.create({
    userId,
    addressType,
    serviceName: 'EASYPOST',
    serviceId: providerAddress.id,
    serviceData: providerAddress,
    isPrimary: addressType === 'PICKUP' && !hasPickupAddress,
  });
  return renameId(address.toObject());
};

export const updateAddress = async (userId: string, addressId: string, input: PostalAddress) => {
  const address = await AddressModel.findOne({ _id: addressId, userId, isDeleted: false });
  if (!address) throw notFound('Address not found with this id or it is already deleted');
  const providerAddress = await createVerifiedAddress(input);
  address.set({ serviceData: providerAddress, serviceId: providerAddress.id });
  await address.save();
  return renameId(address.toObject());
};

export const deleteAddress = async (userId: string, addressId: string): Promise<void> => {
  const result = await AddressModel.updateOne(
    { _id: addressId, userId, isDeleted: false },
    { $set: { isDeleted: true } },
  );
  if (result.matchedCount === 0) throw notFound('address not found');
};

export const getAddress = async (userId: string, addressId: string) => {
  const address = await AddressModel.findOne({ _id: addressId, userId, isDeleted: false }).lean();
  if (!address) throw notFound('Address not found');
  return withoutInternalFields(address);
};

export const listAddresses = async (userId: string, addressType: AddressType) => {
  const addresses = await AddressModel.find({ userId, addressType, isDeleted: false }).lean();
  if (addresses.length === 0) throw notFound('No addresses found');
  return addresses.map(withoutInternalFields);
};

/** `serviceId` is the provider's identifier, which clients use to refer to an address. */
export const setPrimaryAddress = (userId: string, serviceId: string): Promise<void> =>
  runInTransaction(async (session) => {
    const address = await AddressModel.findOne({ userId, serviceId, isDeleted: false }).session(session);
    if (!address) throw notFound('Address not found');
    await AddressModel.updateMany({ userId, _id: { $ne: address._id } }, { $set: { isPrimary: false } }, { session });
    address.isPrimary = true;
    await address.save({ session });
  });

/** Corrects a stored address and, when given, points the order at the corrected one. */
export const verifyAddress = async (serviceId: string, input: PostalAddress, orderId?: string) => {
  if (orderId && !(await OrderModel.exists({ _id: orderId }))) throw notFound('Order not found');
  const address = await AddressModel.findOne({ serviceId });
  if (!address) throw notFound('Address not found with provided serviceId');

  const providerAddress = await createVerifiedAddress(input, { verify: true });
  address.set({ serviceData: providerAddress, serviceId: providerAddress.id });
  await runInTransaction(async (session) => {
    await address.save({ session });
    if (orderId) await OrderModel.updateOne({ _id: orderId }, { $set: { toAddress: providerAddress.id } }, { session });
  });
  return {
    ...renameId(address.toObject()),
    orderUpdated: Boolean(orderId),
    newOrderToAddress: orderId ? providerAddress.id : undefined,
  };
};
