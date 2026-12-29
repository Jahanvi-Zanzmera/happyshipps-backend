import * as SibApiV3Sdk from '@sendinblue/client';

export const sendEmail = async (to: string, subject: string, text: string) => {
    try {
        const apiInstance = new SibApiV3Sdk.TransactionalEmailsApi();

        if (!process.env.BREAVO_API_KEY) {
            throw new Error('BREAVO_API_KEY is not defined');
        }

        apiInstance.setApiKey(SibApiV3Sdk.TransactionalEmailsApiApiKeys.apiKey, process.env.BREAVO_API_KEY);

        const sender = {
            email: process.env.ADMIN_EMAIL || '',
            name: 'HappyShipps'
        };

        // HTML template with modern styling
        const htmlContent = `
            <!DOCTYPE html>
            <html>
            <head>
                <style>
                    .email-container {
                        font-family: Arial, sans-serif;
                        max-width: 600px;
                        margin: 0 auto;
                        padding: 20px;
                        background-color: #ffffff;
                    }
                    .header {
                        background-color: #2563eb;
                        color: white;
                        padding: 20px;
                        text-align: center;
                        border-radius: 5px 5px 0 0;
                    }
                    .content {
                        padding: 20px;
                        line-height: 1.6;
                        color: #333;
                        border: 1px solid #ddd;
                        border-top: none;
                        border-radius: 0 0 5px 5px;
                    }
                    .footer {
                        text-align: center;
                        margin-top: 20px;
                        padding: 20px;
                        color: #666;
                        font-size: 12px;
                    }
                    .button {
                        background-color: #2563eb;
                        color: white;
                        padding: 10px 20px;
                        text-decoration: none;
                        border-radius: 5px;
                        display: inline-block;
                        margin: 10px 0;
                    }
                </style>
            </head>
            <body>
                <div class="email-container">
                    <div class="header">
                        <h1>Reset Your Password - HappyShipps</h1>
                    </div>
                    <div class="content">
                        <p>We received a request to reset your password. Click the button below to create a new password:</p>
                        <a href="${text}" class="button">Reset Password</a>
                        <p>If you didn't request this, you can safely ignore this email.</p>
                        <p>This link will expire in 1 hour for security reasons.</p>
                    </div>
                    <div class="footer">
                        <p>© ${new Date().getFullYear()} HappyShipps. All rights reserved.</p>
                        <p>If you have any questions, please contact us at ${process.env.ADMIN_EMAIL}</p>
                    </div>
                </div>
            </body>
            </html>
        `;

        const sendSmtpEmail = new SibApiV3Sdk.SendSmtpEmail();
        sendSmtpEmail.sender = sender;
        sendSmtpEmail.to = [{ email: to }];
        sendSmtpEmail.subject = subject;
        sendSmtpEmail.htmlContent = htmlContent;
        // Keep text version for email clients that don't support HTML
        sendSmtpEmail.textContent = text;

        const data = await apiInstance.sendTransacEmail(sendSmtpEmail);
        return data;
    } catch (error) {
        console.error('Error sending email:', error);
        throw error;
    }
};


