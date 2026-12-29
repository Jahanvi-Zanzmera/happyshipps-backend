import { requireConfig } from '../config/env';
import { sendHtmlEmail, sendTextEmail } from '../integrations/email';
import type { User } from '../models/userModel';
import { logger } from '../utils/logger';
import { renderPasswordResetEmail } from './templates/passwordResetEmail';

type Contact = Pick<User, 'userName' | 'email' | 'phoneNumber'>;

/** Notifications are best effort: a mail failure is logged and never fails the request. */
const inBackground = (description: string, work: () => Promise<void>): void => {
  Promise.resolve()
    .then(work)
    .catch((error) => logger.error(`Could not send ${description}`, error));
};

export const notifyAdminOfNewUser = (user: Contact): void =>
  inBackground('new user notification', () =>
    sendTextEmail({
      to: requireConfig('ADMIN_EMAIL'),
      subject: 'Happyships: New User Registration Awaiting Approval',
      text: [
        'A new user has registered:',
        `Name: ${user.userName}`,
        `Email: ${user.email}`,
        `Phone: ${user.phoneNumber}`,
        'Please log in to approve or reject this user.',
      ].join('\n'),
    }),
  );

export const notifyUserOfApproval = (user: Contact): void =>
  inBackground('account approval notification', () =>
    sendTextEmail({
      to: user.email,
      subject: 'Your Account Has Been Approved',
      text: `Congratulations ${user.userName}, your account has been approved by the admin. You can now log in to your account.`,
    }),
  );

export const sendPasswordResetLink = (email: string, resetUrl: string): void =>
  inBackground('password reset email', () =>
    sendHtmlEmail({
      to: email,
      subject: 'Password Reset Request',
      html: renderPasswordResetEmail(resetUrl, requireConfig('ADMIN_EMAIL')),
      text: resetUrl,
    }),
  );
