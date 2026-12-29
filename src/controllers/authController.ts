import * as authService from '../services/authService';
import type { SignUpInput } from '../services/authService';
import { currentUser, asyncHandler, queryString, sendSuccess } from '../utils/http';

interface Credentials {
  email: string;
  password: string;
}

export const signUp = asyncHandler(async (req, res) => {
  const { userName, email, phoneNumber, password, shipmentPerDay } = req.body as SignUpInput;
  const data = await authService.signUp({ userName, email, phoneNumber, password, shipmentPerDay });
  sendSuccess(res, 'User registered successfully. Please verify the OTP sent to your email.', data, 201);
});

export const signIn = asyncHandler(async (req, res) => {
  const { email, password } = req.body as Credentials;
  sendSuccess(res, 'Login successful', await authService.signIn(email, password));
});

export const refreshToken = asyncHandler(async (req, res) => {
  const { refreshToken: token } = req.body as { refreshToken: string };
  sendSuccess(res, 'Token refreshed successfully', await authService.refreshSession(token));
});

export const verifyOtp = asyncHandler(async (req, res) => {
  const { email, emailOtp } = req.body as { email: string; emailOtp: string };
  await authService.verifyOtp(email, emailOtp);
  sendSuccess(res, 'OTP verified successfully. User is now verified.');
});

export const resendOtp = asyncHandler(async (req, res) => {
  await authService.resendOtp((req.body as Credentials).email);
  sendSuccess(res, 'OTP resent successfully.');
});

export const forgotPassword = asyncHandler(async (req, res) => {
  await authService.requestPasswordReset((req.body as Credentials).email);
  sendSuccess(res, 'Password reset link has been sent to your email');
});

export const resetPassword = asyncHandler(async (req, res) => {
  // Links in older mails read `?token=X?email=Y`, which leaves the address attached to the token.
  const [token] = (queryString(req.query.token) ?? '').split('?');
  await authService.resetPassword(token, (req.body as Credentials).password);
  sendSuccess(res, 'Password has been reset successfully');
});

export const changePassword = asyncHandler(async (req, res) => {
  const { oldPassword, newPassword } = req.body as { oldPassword: string; newPassword: string };
  await authService.changePassword(currentUser(req).userId, oldPassword, newPassword);
  sendSuccess(res, 'Password changed successfully. All sessions have been logged out.');
});

export const sendVerificationMail = asyncHandler(async (req, res) => {
  await authService.sendVerificationMail(req.params.email);
  sendSuccess(res, 'Verification mail sent successfully');
});
