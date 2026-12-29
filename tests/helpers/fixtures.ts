import bcrypt from 'bcryptjs';
import { AddressModel, type AddressDocument } from '../../src/models/addressModel';
import { OrderModel, type Order, type OrderDocument } from '../../src/models/orderModel';
import { UserModel, type User, type UserDocument } from '../../src/models/userModel';
import { issueTokens } from '../../src/services/tokenService';
import type { AuthUser } from '../../src/types/auth';

export const PASSWORD = 'correct-horse';
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

let counter = 0;
const next = (): number => (counter += 1);

export const createUser = (fields: Partial<User> = {}): Promise<UserDocument> => {
  const number = next();
  return UserModel.create({
    userName: `User ${number}`,
    email: `user${number}@example.com`,
    phoneNumber: `555${String(number).padStart(7, '0')}`,
    password: passwordHash,
    role: 'CUSTOMER',
    isVerified: true,
    isAdminApproved: true,
    isActive: true,
    ...fields,
  });
};

export const bearer = (user: UserDocument): string => `Bearer ${issueTokens(user.toObject()).accessToken}`;

export const asRequester = (user: UserDocument): AuthUser => ({ userId: user._id.toString(), role: user.role });

export const postalAddress = {
  name: 'Jane Doe',
  company: 'Example Inc',
  street1: '1 Main Street',
  street2: '',
  city: 'New York',
  state: 'NY',
  zip: '10001',
  country: 'US',
  phone: '5551112222',
  email: 'jane@example.com',
};

export const createAddress = (
  user: UserDocument,
  addressType: 'PICKUP' | 'DELIVERY' = 'PICKUP',
  isPrimary = true,
): Promise<AddressDocument> => {
  const serviceId = `adr_${String(next()).padStart(32, '0')}`;
  return AddressModel.create({
    userId: user._id,
    addressType,
    isPrimary,
    serviceName: 'EASYPOST',
    serviceId,
    serviceData: { ...postalAddress, id: serviceId },
  });
};

export const createOrder = (user: UserDocument, fields: Partial<Order> = {}): Promise<OrderDocument> =>
  OrderModel.create({
    _id: `HS_${1_000_000 + next()}`,
    userId: user._id,
    price: 100,
    shipments: { items: ['Ring'], category: 'JEWELLERY', quantity: 1, price: 20, weight: 1 },
    packageDimension: { length: 10, width: 10, height: 10, weight: 500 },
    billableWeight: 500,
    ...fields,
  });
