import type { QueryFilter } from 'mongoose';
import { UserGroupModel, type UserGroup } from '../models/userGroupModel';
import { notFound } from '../utils/appError';
import type { Pagination } from '../utils/pagination';

export interface GroupInput {
  groupName: string;
  users: string[];
  pricingSet: { price: number };
  services: string[];
}

export type GroupUpdate = Partial<GroupInput> & { totalOrderCount?: number };

export interface GroupListQuery {
  search?: string;
  service?: string;
  minPrice?: number;
  maxPrice?: number;
  minOrderCount?: number;
  maxOrderCount?: number;
  pagination: Pagination;
}

const range = (min?: number, max?: number) =>
  min === undefined && max === undefined
    ? undefined
    : { ...(min === undefined ? {} : { $gte: min }), ...(max === undefined ? {} : { $lte: max }) };

const findGroup = async (groupId: string, message: string) => {
  const group = await UserGroupModel.findOne({ _id: groupId, isDeleted: false });
  if (!group) throw notFound(message);
  return group;
};

export const createGroup = (input: GroupInput, createdBy: string) => UserGroupModel.create({ ...input, createdBy });

export const updateGroup = async (groupId: string, changes: GroupUpdate) => {
  const group = await findGroup(groupId, 'User group not found');
  for (const [field, value] of Object.entries(changes)) {
    if (value !== undefined && value !== '') group.set(field, value);
  }
  return group.save();
};

export const deleteGroup = async (groupId: string) => {
  const group = await findGroup(groupId, 'User group not found');
  group.isDeleted = true;
  return group.save();
};

export const getGroup = (groupId: string) => findGroup(groupId, 'Group not found');

export const listGroupsOfUser = (userId: string) => UserGroupModel.find({ users: userId, isDeleted: false }).lean();

export const listGroups = async (query: GroupListQuery) => {
  const filter: QueryFilter<UserGroup> = { isDeleted: false };
  if (query.search) filter.$text = { $search: query.search };
  if (query.service) filter.services = query.service;
  const price = range(query.minPrice, query.maxPrice);
  if (price) filter['pricingSet.price'] = price;
  const orderCount = range(query.minOrderCount, query.maxOrderCount);
  if (orderCount) filter.totalOrderCount = orderCount;

  const [groups, total] = await Promise.all([
    UserGroupModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(query.pagination.skip)
      .limit(query.pagination.limit)
      .lean(),
    UserGroupModel.countDocuments(filter),
  ]);
  return { groups, total };
};
