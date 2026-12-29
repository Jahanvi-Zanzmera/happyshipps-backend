import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { sendEmailOtp, verifyEmailOtp } from '../integrations/otpless';
import { UserModel, type User } from '../models/userModel';
import { UserSecretModel } from '../models/userSecretModel';
import { badRequest, forbidden, notFound, unauthorized } from '../utils/appError';
import { runInTransaction } from '../utils/transaction';
import { notifyAdminOfNewUser, sendPasswordResetLink } from './notificationService';
import { issueTokens, verifyRefreshToken, type TokenPair } from './tokenService';

const PASSWORD_HASH_ROUNDS = 10;
const RESET_TOKEN_LIFETIME_MS = 60 * 60 * 1000;
const OTP_SECRET_KEY = 'emailOrderId';
/** Compared against when the account does not exist, so both cases take equally long. */
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), PASSWORD_HASH_ROUNDS);

export interface SignUpInput {
  userName: string;
  email: string;
  phoneNumber: string;
  password: string;
  shipmentPerDay?: number;
}

export type UserProfile = Pick<User, 'userName' | 'email' | 'phoneNumber' | 'role'> & { id: User['_id'] };

export const hashPassword = (password: string): Promise<string> => bcrypt.hash(password, PASSWORD_HASH_ROUNDS);

export const toProfile = (user: User): UserProfile => ({
  id: user._id,
  userName: user.userName,
  email: user.email,
  phoneNumber: user.phoneNumber,
  role: user.role,
});

const hashResetToken = (token: string): string => createHash('sha256').update(token).digest('hex');

export const signUp = async (input: SignUpInput): Promise<{ email: string }> => {
  const [emailTaken, phoneTaken] = await Promise.all([
    UserModel.exists({ email: input.email }),
    UserModel.exists({ phoneNumber: input.phoneNumber }),
  ]);
  if (emailTaken) throw badRequest('Email already exists, Please contact the service provider to get verified.');
  if (phoneTaken) throw badRequest('Phone number already exists, Please contact the service provider to get verified.');

  // The role is never taken from the request: everyone who signs up is a customer.
  const user = new UserModel({ ...input, password: await hashPassword(input.password), role: 'CUSTOMER' });
  await user.validate();
  const otpReference = await sendEmailOtp(input.email);
  await runInTransaction(async (session) => {
    await user.save({ session });
    await UserSecretModel.create([{ userId: user._id, secretKey: OTP_SECRET_KEY, secretValue: otpReference }], {
      session,
    });
  });

  notifyAdminOfNewUser(user);
  return { email: user.email };
};

export const signIn = async (email: string, password: string): Promise<TokenPair & { user: UserProfile }> => {
  const user = await UserModel.findOne({ email }).lean();
  const passwordMatches = await bcrypt.compare(password, user?.password ?? DUMMY_HASH);
  if (!user || !passwordMatches) throw badRequest('Invalid credentials');

  if (user.role !== 'ADMIN' && (!user.isVerified || !user.isAdminApproved)) {
    throw forbidden('Your account is not yet approved. Please contact the admin for approval.');
  }
  if (!user.isActive) {
    throw forbidden('Your account has been deactivated for some reason. Please contact the service provider.');
  }
  if (user.isDeleted) {
    throw forbidden('Your account has been deleted for some reason. Please contact the service provider.');
  }
  return { ...issueTokens(user), user: toProfile(user) };
};

export const refreshSession = async (refreshToken: string): Promise<TokenPair> => {
  const invalidToken = unauthorized('Invalid refresh token');
  let userId: string;
  let tokenVersion: number;
  try {
    ({ userId, tokenVersion } = verifyRefreshToken(refreshToken));
  } catch {
    throw invalidToken;
  }
  const user = await UserModel.findById(userId).lean();
  if (!user || !user.isActive || user.isDeleted || (user.tokenVersion ?? 0) !== tokenVersion) throw invalidToken;
  return issueTokens(user);
};

const requestEmailVerification = async (user: Pick<User, '_id' | 'email'>): Promise<void> => {
  const otpReference = await sendEmailOtp(user.email);
  await UserSecretModel.updateOne(
    { userId: user._id },
    { $set: { secretKey: OTP_SECRET_KEY, secretValue: otpReference } },
    { upsert: true },
  );
};

/** Does nothing for unknown or verified accounts, and does not tell the caller. */
export const resendOtp = async (email: string): Promise<void> => {
  const user = await UserModel.findOne({ email, isVerified: false, isDeleted: false }).select('email').lean();
  if (user) await requestEmailVerification(user);
};

/** Administrator action, so problems are reported. */
export const sendVerificationMail = async (email: string): Promise<void> => {
  const user = await UserModel.findOne({ email, isDeleted: false }).select('email isVerified').lean();
  if (!user) throw notFound('User not found');
  if (user.isVerified) throw badRequest('User is already verified');
  await requestEmailVerification(user);
};

export const verifyOtp = async (email: string, otp: string): Promise<void> => {
  const failure = badRequest('OTP verification failed. Ensure OTP is correct.');
  const user = await UserModel.findOne({ email }).select('_id').lean();
  const secret = user && (await UserSecretModel.findOne({ userId: user._id }).lean());
  if (!user || !secret) throw failure;
  if (!(await verifyEmailOtp(email, otp, secret.secretValue))) throw failure;
  await UserModel.updateOne({ _id: user._id }, { $set: { isVerified: true } });
  await UserSecretModel.deleteMany({ userId: user._id });
};

export const changePassword = async (userId: string, oldPassword: string, newPassword: string): Promise<void> => {
  const user = await UserModel.findById(userId);
  if (!user) throw notFound('User not found');
  if (!(await bcrypt.compare(oldPassword, user.password))) throw badRequest('Incorrect old password');
  user.password = await hashPassword(newPassword);
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();
};

/** Does nothing for unknown accounts, and does not tell the caller. */
export const requestPasswordReset = async (email: string): Promise<void> => {
  const token = randomBytes(32).toString('hex');
  const user = await UserModel.findOneAndUpdate(
    { email, isDeleted: false },
    {
      $set: {
        resetPasswordToken: hashResetToken(token),
        resetPasswordExpires: new Date(Date.now() + RESET_TOKEN_LIFETIME_MS),
      },
    },
  ).lean();
  if (!user) return;

  const resetUrl = new URL('/reset-password', env.appUrl);
  resetUrl.search = new URLSearchParams({ token, email: user.email }).toString();
  sendPasswordResetLink(user.email, resetUrl.toString());
};

export const resetPassword = async (token: string, password: string): Promise<void> => {
  const user = await UserModel.findOneAndUpdate(
    { resetPasswordToken: hashResetToken(token), resetPasswordExpires: { $gt: new Date() } },
    {
      $set: { password: await hashPassword(password) },
      $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 },
      $inc: { tokenVersion: 1 },
    },
  ).lean();
  if (!user) throw badRequest('Invalid or expired token');
};
