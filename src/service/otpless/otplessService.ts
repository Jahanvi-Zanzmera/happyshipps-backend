import dotenv from 'dotenv';
import axios from 'axios';
dotenv.config();

const clientId = process.env.CLIENT_ID;
const clientSecret = process.env.CLIENT_SECRET;


const otpLength = 6;
const expiry = 600; // OTP expiry time in seconds

export const sendOtp = async (
    contact: string, // Can be phoneNumber or email
    channel: 'WHATSAPP' | 'SMS' | 'EMAIL' // Determines the channel for sending OTP
) => {
    try {
        // Build the payload conditionally based on the channel
        const payload: any = {
            otpLength: otpLength,
            channel: channel,
            expiry: expiry
        };


        payload.email = contact;

        const response = await axios.post('https://auth.otpless.app/auth/otp/v1/send', payload, {
            headers: {
                clientId: clientId,
                clientSecret: clientSecret,
                'Content-Type': 'application/json'
            }
        });

        return response.data;
    } catch (error) {
        console.error('Error sending OTP:', error);
        return { success: false, message: 'Error sending OTP' };
    }
};


export const verifyOtp = async (
    contact: string, // Can be phoneNumber or email
    otp: string,
    orderId: string,
    channel: 'SMS' | 'EMAIL' // Determines if the OTP was sent via SMS or email
) => {
    try {
        // Build the payload conditionally based on the channel
        const payload: any = {
            otp,
            orderId
        };

        payload.email = contact;

        const response = await axios.post('https://auth.otpless.app/auth/otp/v1/verify', payload, {
            headers: {
                clientId: clientId,
                clientSecret: clientSecret,
                'Content-Type': 'application/json'
            }
        });

        return response.data;
    } catch (error) {
        console.error('Error verifying OTP:', error);
        return { success: false, message: 'Error verifying OTP' };
    }
};


export const resendOtp = async (orderId: string) => {
    try {
        const response = await axios.post('https://auth.otpless.app/auth/otp/v1/resend', {
            orderId
        }, {
            headers: {
                clientId: clientId,
                clientSecret: clientSecret,
                'Content-Type': 'application/json'
            }
        });

        return response.data;
    } catch (error) {
        console.error('Error resending OTP:', error);
        return { success: false, message: 'Error resending OTP' };
    }
};


