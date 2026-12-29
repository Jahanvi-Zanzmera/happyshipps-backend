import validator from 'validator';

export const renderPasswordResetEmail = (resetUrl: string, contactEmail: string): string => `<!DOCTYPE html>
<html>
<head>
  <style>
    .email-container { font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #ffffff; }
    .header { background-color: #2563eb; color: white; padding: 20px; text-align: center; border-radius: 5px 5px 0 0; }
    .content { padding: 20px; line-height: 1.6; color: #333; border: 1px solid #ddd; border-top: none; border-radius: 0 0 5px 5px; }
    .footer { text-align: center; margin-top: 20px; padding: 20px; color: #666; font-size: 12px; }
    .button { background-color: #2563eb; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block; margin: 10px 0; }
  </style>
</head>
<body>
  <div class="email-container">
    <div class="header"><h1>Reset Your Password - HappyShipps</h1></div>
    <div class="content">
      <p>We received a request to reset your password. Click the button below to create a new password:</p>
      <a href="${validator.escape(resetUrl)}" class="button">Reset Password</a>
      <p>If you didn't request this, you can safely ignore this email.</p>
      <p>This link will expire in 1 hour for security reasons.</p>
    </div>
    <div class="footer">
      <p>© ${new Date().getUTCFullYear()} HappyShipps. All rights reserved.</p>
      <p>If you have any questions, please contact us at ${validator.escape(contactEmail)}</p>
    </div>
  </div>
</body>
</html>`;
