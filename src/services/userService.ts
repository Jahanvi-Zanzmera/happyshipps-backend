import type { QueryFilter, SortOrder } from 'mongoose';
import type { Role } from '../constants/roles';
import { AddressModel, type Address } from '../models/addressModel';
import { UserModel, type User } from '../models/userModel';
import { badRequest, notFound } from '../utils/appError';
import { renameId } from '../utils/documents';
import { pageInfo, type PageInfo, type Pagination } from '../utils/pagination';
import { containsRegExp } from '../utils/strings';
import { hashPassword, toProfile, type UserProfile } from './authService';
import { notifyUserOfApproval } from './notificationService';

const PRIVATE_FIELDS = '-password -resetPasswordToken -resetPasswordExpires -tokenVersion';
const SORTABLE_FIELDS = ['createdAt', 'updatedAt', 'userName', 'email', 'phoneNumber', 'role', 'balance'];
const PROFILE_FIELDS = ['userName', 'phoneNumber', 'shipmentPerDay'] as const;

type ProfileUpdate = Partial<Pick<User, (typeof PROFILE_FIELDS)[number]>>;

export interface UserListQuery {
  role?: string;
  userId?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: string;
  pagination: Pagination;
}

export type AccountUpdate = Partial<
  Pick<
    User,
    'userName' | 'email' | 'phoneNumber' | 'role' | 'isDeleted' | 'isActive' | 'isVerified' | 'credit' | 'debit'
  >
>;

export const getProfile = async (userId: string) => {
  const user = await UserModel.findById(userId)
    .select('userName email phoneNumber role shipmentPerDay createdAt updatedAt')
    .lean();
  if (!user) throw notFound('User not found');
  return renameId(user);
};

export const updateProfile = async (userId: string, changes: ProfileUpdate) => {
  const user = await UserModel.findById(userId);
  if (!user) throw notFound('User not found');
  const provided = PROFILE_FIELDS.filter((field) => changes[field] !== undefined);
  if (provided.length === 0) throw badRequest('No update data provided');
  for (const field of provided) user.set(field, changes[field]);
  await user.save();
  return { ...Object.fromEntries(provided.map((field) => [field, user[field]])), id: user._id };
};

const findPickupAddresses = async (userIds: User['_id'][]): Promise<Map<string, Address>> => {
  const addresses = await AddressModel.find({ userId: { $in: userIds }, addressType: 'PICKUP', isDeleted: false })
    .sort({ isPrimary: 1, createdAt: 1 })
    .lean();
  // Later entries win, which leaves each user's primary, then newest, address.
  return new Map(addresses.map((address) => [address.userId.toString(), address]));
};

export const listUsers = async (query: UserListQuery): Promise<{ users: unknown[]; pageInfo: PageInfo }> => {
  const filter: QueryFilter<User> = { isDeleted: false, role: query.role ? (query.role as Role) : { $ne: 'ADMIN' } };
  if (query.userId) filter._id = query.userId;
  if (query.search) {
    const search = containsRegExp(query.search);
    filter.$or = [{ userName: search }, { email: search }, { phoneNumber: search }];
  }
  const sortBy = SORTABLE_FIELDS.includes(query.sortBy ?? '') ? (query.sortBy as string) : 'createdAt';
  const sort: Record<string, SortOrder> = { [sortBy]: query.sortOrder === 'asc' ? 1 : -1 };

  const [users, total] = await Promise.all([
    UserModel.find(filter)
      .select(PRIVATE_FIELDS)
      .sort(sort)
      .skip(query.pagination.skip)
      .limit(query.pagination.limit)
      .lean(),
    UserModel.countDocuments(filter),
  ]);
  const pickupAddresses = await findPickupAddresses(users.map((user) => user._id));
  return {
    users: users.map((user) => ({
      ...renameId(user),
      pickupAddress: pickupAddresses.get(user._id.toString()) ?? null,
    })),
    pageInfo: pageInfo(total, query.pagination),
  };
};

export const createUser = async (
  input: Pick<User, 'userName' | 'email' | 'phoneNumber' | 'password' | 'role'>,
): Promise<UserProfile> => {
  const existing = await UserModel.exists({ $or: [{ email: input.email }, { phoneNumber: input.phoneNumber }] });
  if (existing) throw badRequest('User with this email or phone number already exists.');
  const user = await UserModel.create({
    ...input,
    password: await hashPassword(input.password),
    isVerified: true,
    isAdminApproved: true,
    isActive: true,
  });
  return toProfile(user);
};

export const setUserActive = async (userId: string, isActive: boolean) => {
  const user = await UserModel.findByIdAndUpdate(userId, { $set: { isActive } }, { returnDocument: 'after' }).lean();
  if (!user) throw notFound('User not found');
  const { id, ...profile } = toProfile(user);
  return { userId: id, ...profile, isActive: user.isActive };
};

export const decideApproval = async (userId: string, isApproved: boolean): Promise<{ userId: User['_id'] }> => {
  const user = await UserModel.findByIdAndUpdate(userId, {
    $set: { isAdminApproved: isApproved, isVerified: isApproved, isActive: isApproved },
  }).lean();
  if (!user) throw notFound('User not found');
  if (isApproved) notifyUserOfApproval(user);
  return { userId: user._id };
};

export const setUserRole = async (userId: string, role: Role): Promise<UserProfile> => {
  const user = await UserModel.findByIdAndUpdate(userId, { $set: { role } }, { returnDocument: 'after' }).lean();
  if (!user) throw notFound('User not found');
  return toProfile(user);
};

const assertUnused = async (userId: string, field: 'email' | 'phoneNumber', value: string, message: string) => {
  if (await UserModel.exists({ [field]: value, _id: { $ne: userId } })) throw badRequest(message);
};

/** Returns null when the update deleted the account. */
export const updateAccount = async (userId: string, changes: AccountUpdate) => {
  const user = await UserModel.findById(userId);
  if (!user) throw notFound('User not found');
  if (changes.email) await assertUnused(userId, 'email', changes.email, 'Email already in use');
  if (changes.phoneNumber) await assertUnused(userId, 'phoneNumber', changes.phoneNumber, 'Phone number already in use');
  if (changes.isDeleted === true) {
    await user.deleteOne();
    return null;
  }
  for (const [field, value] of Object.entries(changes)) {
    if (value !== undefined && value !== '') user.set(field, value);
  }
  await user.save();
  return UserModel.findById(userId).select(PRIVATE_FIELDS).lean();
};
