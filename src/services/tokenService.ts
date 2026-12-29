import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { Role } from '../constants/roles';
import type { User } from '../models/userModel';

const ALGORITHM = 'HS256';

export interface TokenPayload {
  userId: string;
  role: Role;
  tokenVersion: number;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export const issueTokens = (user: Pick<User, '_id' | 'role' | 'tokenVersion'>): TokenPair => {
  const payload: TokenPayload = {
    userId: user._id.toString(),
    role: user.role,
    tokenVersion: user.tokenVersion ?? 0,
  };
  return {
    accessToken: jwt.sign(payload, env.jwtAccessSecret, { algorithm: ALGORITHM, expiresIn: '1d' }),
    refreshToken: jwt.sign(payload, env.jwtRefreshSecret, { algorithm: ALGORITHM, expiresIn: '7d' }),
  };
};

const verify = (token: string, secret: string): TokenPayload => {
  const decoded = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
  if (typeof decoded === 'string') throw new Error('Unexpected token payload');
  const { userId, role, tokenVersion = 0 } = decoded as Partial<TokenPayload>;
  if (typeof userId !== 'string' || !role) throw new Error('Unexpected token payload');
  return { userId, role, tokenVersion };
};

export const verifyAccessToken = (token: string): TokenPayload => verify(token, env.jwtAccessSecret);
export const verifyRefreshToken = (token: string): TokenPayload => verify(token, env.jwtRefreshSecret);
