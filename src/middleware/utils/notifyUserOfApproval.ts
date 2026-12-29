import nodemailer from 'nodemailer';
import { IUser } from '../../models/userModel';


// Function to notify user of approval
export const notifyUserOfApproval = async (user: IUser) => {
    const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
            user: process.env.ADMIN_EMAIL,
            pass: process.env.ADMIN_EMAIL_PASSWORD,
        },
    });

    const mailOptions = {
        from: process.env.ADMIN_EMAIL,
        to: user.email,
        subject: 'Your Account Has Been Approved',
        text: `Congratulations ${user.userName}, your account has been approved by the admin. You can now log in to your account.`,
    };

    try {
        await transporter.sendMail(mailOptions);
        console.log('Notification sent to user.');
    } catch (error) {
        console.error('Error sending notification to user:', error);
    }
};