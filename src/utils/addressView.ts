import type { Types } from 'mongoose';
import type { Address } from '../models/addressModel';
import type { PostalAddress } from '../types/address';

export interface AddressView extends Omit<PostalAddress, 'company'> {
  id?: Types.ObjectId;
  serviceId?: string;
}

/** The flat address shape used in order listings. Fields that are not stored are left out of the JSON. */
export const toAddressView = (address?: Address): AddressView => {
  const { name, street1, street2, city, state, zip, country, phone, email } = address?.serviceData ?? {};
  return {
    id: address?._id,
    serviceId: address?.serviceId,
    name,
    street1,
    street2,
    city,
    state,
    zip,
    country,
    phone,
    email,
  };
};
