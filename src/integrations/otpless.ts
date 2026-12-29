import axios from 'axios';
import { requireConfig } from '../config/env';
import { AppError } from '../utils/appError';

const BASE_URL = 'https://auth.otpless.app/auth/otp/v1';
const OTP_LENGTH = 6;
const OTP_EXPIRY_SECONDS = 600;
const TIMEOUT_MS = 15_000;

const post = async <T>(path: string, payload: unknown): Promise<T> => {
  const { data } = await axios.post<T>(`${BASE_URL}${path}`, payload, {
    timeout: TIMEOUT_MS,
    headers: { clientId: requireConfig('CLIENT_ID'), clientSecret: requireConfig('CLIENT_SECRET') },
  });
  return data;
};

/** Emails a one-time code and returns the reference needed to check it. */
export const sendEmailOtp = async (email: string): Promise<string> => {
  const { orderId } = await post<{ orderId?: string }>('/send', {
    otpLength: OTP_LENGTH,
    channel: 'EMAIL',
    expiry: OTP_EXPIRY_SECONDS,
    email,
  });
  if (!orderId) throw new AppError(502, 'The verification code could not be sent');
  return orderId;
};

export const verifyEmailOtp = async (email: string, otp: string, reference: string): Promise<boolean> => {
  try {
    const result = await post<{ isOTPVerified?: boolean }>('/verify', { otp, orderId: reference, email });
    return result.isOTPVerified === true;
  } catch (error) {
    // The provider answers 4xx for a wrong or expired code; anything else is an outage.
    if (axios.isAxiosError(error) && error.response && error.response.status < 500) return false;
    throw error;
  }
};
