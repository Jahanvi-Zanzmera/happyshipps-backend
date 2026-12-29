import { Schema, model, type HydratedDocument, type Types } from 'mongoose';
import { ADDRESS_TYPES, CARRIER_SERVICES, type AddressType, type CarrierService } from '../constants/statuses';
import type { ProviderAddress } from '../types/address';

export interface Address {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  isDeleted: boolean;
  isPrimary: boolean;
  addressType: AddressType;
  serviceName: CarrierService;
  /** Identifier given by the address provider; orders refer to addresses by it. */
  serviceId?: string;
  serviceData?: ProviderAddress;
  createdAt: Date;
  updatedAt: Date;
}

export type AddressDocument = HydratedDocument<Address>;

const addressSchema = new Schema<Address>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'Users', required: true, index: true },
    isDeleted: { type: Boolean, default: false },
    isPrimary: { type: Boolean, default: false },
    addressType: { type: String, enum: ADDRESS_TYPES, default: 'DELIVERY', required: true },
    serviceName: { type: String, enum: CARRIER_SERVICES, default: 'EASYPOST', required: true },
    serviceId: { type: String, index: true },
    serviceData: { type: Object },
  },
  { timestamps: true },
);

export const AddressModel = model<Address>('Address', addressSchema);
