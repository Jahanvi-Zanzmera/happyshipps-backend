import nodemailer from 'nodemailer';
import { IUser } from '../../models/userModel';

// Function to notify admin of a new user
export const notifyAdminOfNewUser = async (user: IUser) => {
    const transporter = nodemailer.createTransport({
        service: 'gmail', // or any other service
        auth: {
            user: process.env.ADMIN_EMAIL,
            pass: process.env.ADMIN_EMAIL_PASSWORD,
        },
    });

    const mailOptions = {
        from: process.env.ADMIN_EMAIL,
        to: process.env.ADMIN_EMAIL,
        subject: 'Happyships: New User Registration Awaiting Approval',
        text: `A new user has registered:
        
        Name: ${user.userName}
        Email: ${user.email}
        Phone: ${user.phoneNumber}
        Please log in to approve or reject this user.`,
    };

    try {
        await transporter.sendMail(mailOptions);
        console.log('Notification sent to admin.');
    } catch (error) {
        console.error('Error sending notification to admin:', error);
    }
};
