export const ROLES = ['ADMIN', 'CUSTOMER', 'ORDER_MANAGER', 'DELIVERY_MAN', 'SUPER_ADMIN'] as const;
export type Role = (typeof ROLES)[number];

/** Roles an administrator may assign. */
export const ASSIGNABLE_ROLES: readonly Role[] = ['ADMIN', 'CUSTOMER', 'ORDER_MANAGER', 'DELIVERY_MAN'];
/** Roles that may work on any customer's orders. */
export const ORDER_STAFF: readonly Role[] = ['ADMIN', 'ORDER_MANAGER'];
/** Roles that may see and scan parcels waiting for pickup. */
export const PICKUP_STAFF: readonly Role[] = ['ADMIN', 'ORDER_MANAGER', 'DELIVERY_MAN'];

export const isOrderStaff = (role: Role): boolean => ORDER_STAFF.includes(role);
export const isPickupStaff = (role: Role): boolean => PICKUP_STAFF.includes(role);
