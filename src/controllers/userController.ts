import type { Role } from '../constants/roles';
import * as dashboardService from '../services/dashboardService';
import * as userService from '../services/userService';
import type { AccountUpdate } from '../services/userService';
import { asyncHandler, currentUser, queryString, sendSuccess } from '../utils/http';
import { readPagination } from '../utils/pagination';

export const getMe = asyncHandler(async (req, res) => {
  sendSuccess(res, 'User fetched successfully', await userService.getProfile(currentUser(req).userId));
});

export const updateMe = asyncHandler(async (req, res) => {
  const { userName, phoneNumber, shipmentPerDay } = req.body as Parameters<typeof userService.updateProfile>[1];
  const data = await userService.updateProfile(currentUser(req).userId, { userName, phoneNumber, shipmentPerDay });
  sendSuccess(res, 'User updated successfully', data);
});

export const listUsers = asyncHandler(async (req, res) => {
  const data = await userService.listUsers({
    role: queryString(req.query.userType)?.toUpperCase(),
    userId: queryString(req.query.userId),
    search: queryString(req.query.search),
    sortBy: queryString(req.query.sortBy),
    sortOrder: queryString(req.query.sortOrder),
    pagination: readPagination(req.query),
  });
  sendSuccess(res, 'Users fetched successfully', data);
});

export const createUser = asyncHandler(async (req, res) => {
  const { userName, email, phoneNumber, password, role } = req.body as Parameters<typeof userService.createUser>[0];
  const user = await userService.createUser({ userName, email, phoneNumber, password, role });
  // Clients read this response from `user`, not from `data`.
  res.status(201).json({ success: true, message: 'User created successfully by admin.', user });
});

export const setActive = asyncHandler(async (req, res) => {
  const { userId, isActive } = req.body as { userId: string; isActive: boolean };
  const data = await userService.setUserActive(userId, isActive);
  sendSuccess(res, `User has been ${isActive ? 'activated' : 'deactivated'}`, [data]);
});

export const decideApproval = asyncHandler(async (req, res) => {
  const { isApproved } = req.body as { isApproved: boolean };
  const data = await userService.decideApproval(req.params.userId, isApproved);
  sendSuccess(res, `User ${isApproved ? 'approved' : 'declined'} successfully`, data);
});

export const setRole = asyncHandler(async (req, res) => {
  const { id, role } = req.body as { id: string; role: Role };
  sendSuccess(res, 'User role updated successfully', await userService.setUserRole(id, role));
});

export const updateAccount = asyncHandler(async (req, res) => {
  const { userName, email, phoneNumber, role, isDeleted, isActive, isVerified, credit, debit } =
    req.body as AccountUpdate;
  const user = await userService.updateAccount(req.params.userId, {
    userName,
    email,
    phoneNumber,
    role,
    isDeleted,
    isActive,
    isVerified,
    credit,
    debit,
  });
  if (user) sendSuccess(res, 'User updated successfully', user);
  else sendSuccess(res, 'User deleted successfully');
});

export const getPendingCounts = asyncHandler(async (_req, res) => {
  sendSuccess(res, 'Counts fetched successfully', await dashboardService.getPendingCounts());
});
