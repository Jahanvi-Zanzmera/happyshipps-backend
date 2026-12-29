import axios from 'axios';
import nodemailer from 'nodemailer';
import { requireConfig } from '../config/env';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';
const SENDER_NAME = 'HappyShipps';
const TIMEOUT_MS = 15_000;

export interface HtmlEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface TextEmail {
  to: string;
  subject: string;
  text: string;
}

/** Sends a designed email through Brevo. */
export const sendHtmlEmail = async ({ to, subject, html, text }: HtmlEmail): Promise<void> => {
  await axios.post(
    BREVO_URL,
    {
      sender: { email: requireConfig('ADMIN_EMAIL'), name: SENDER_NAME },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    },
    { timeout: TIMEOUT_MS, headers: { 'api-key': requireConfig('BREAVO_API_KEY') } },
  );
};

/** Sends a plain notification through the administrator's mailbox. */
export const sendTextEmail = async (email: TextEmail): Promise<void> => {
  const user = requireConfig('ADMIN_EMAIL');
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass: requireConfig('ADMIN_EMAIL_PASSWORD') },
  });
  await transporter.sendMail({ from: user, ...email });
};
