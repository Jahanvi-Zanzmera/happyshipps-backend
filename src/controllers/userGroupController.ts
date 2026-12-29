import * as userGroupService from '../services/userGroupService';
import type { GroupInput, GroupUpdate } from '../services/userGroupService';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';
import { readPagination } from '../utils/pagination';

const queryNumber = (value: unknown): number | undefined => {
  const text = queryString(value);
  return text === undefined ? undefined : Number(text);
};

export const createGroup = asyncHandler(async (req, res) => {
  const { groupName, users, pricingSet, services } = req.body as GroupInput;
  const input = { groupName, users, pricingSet, services };
  sendSuccess(
    res,
    'User group created successfully',
    await userGroupService.createGroup(input, currentUser(req).userId),
    201,
  );
});

export const updateGroup = asyncHandler(async (req, res) => {
  const { groupId, groupName, users, userIds, pricingSet, totalOrderCount, services } = req.body as GroupUpdate & {
    groupId: string;
    userIds?: string[];
  };
  const changes = { groupName, users: users ?? userIds, pricingSet, totalOrderCount, services };
  sendSuccess(res, 'User group updated successfully', await userGroupService.updateGroup(groupId, changes));
});

export const deleteGroup = asyncHandler(async (req, res) => {
  const { groupId } = req.body as { groupId: string };
  sendSuccess(res, 'User group marked as deleted', await userGroupService.deleteGroup(groupId));
});

/** Clients expect this list's totals next to `data` instead of inside it. */
export const listGroups = asyncHandler(async (req, res) => {
  const groupId = queryString(req.query.groupId);
  if (groupId) {
    res.json({ success: true, data: await userGroupService.getGroup(groupId) });
    return;
  }
  const userId = queryString(req.query.userId);
  if (userId) {
    const data = await userGroupService.listGroupsOfUser(userId);
    res.json({ success: true, data, total: data.length });
    return;
  }
  const pagination = readPagination(req.query);
  const { groups, total } = await userGroupService.listGroups({
    search: queryString(req.query.search),
    service: queryString(req.query.service),
    minPrice: queryNumber(req.query.minPrice),
    maxPrice: queryNumber(req.query.maxPrice),
    minOrderCount: queryNumber(req.query.minOrderCount),
    maxOrderCount: queryNumber(req.query.maxOrderCount),
    pagination,
  });
  res.json({ success: true, data: groups, total, page: pagination.page, limit: pagination.limit });
});
