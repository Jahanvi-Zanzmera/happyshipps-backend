import type { Role } from '../constants/roles';

export interface AuthUser {
  userId: string;
  role: Role;
}
