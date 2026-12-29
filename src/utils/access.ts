import type { Types } from 'mongoose';
import { isOrderStaff } from '../constants/roles';
import type { AuthUser } from '../types/auth';
import { forbidden } from './appError';

/** Allows the owner of an order and order staff; everyone else gets a 403. */
export const assertCanAccessOrder = (
  requester: AuthUser,
  order: { userId: Types.ObjectId },
  message = 'Not authorized to access this order',
): void => {
  if (!isOrderStaff(requester.role) && !order.userId.equals(requester.userId)) throw forbidden(message);
};

/** Customers always act for themselves; order staff may act for the user they name. */
export const resolveUserId = (requester: AuthUser, requestedUserId?: string): string =>
  requestedUserId && isOrderStaff(requester.role) ? requestedUserId : requester.userId;
