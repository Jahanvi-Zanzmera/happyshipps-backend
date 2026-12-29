import {signUpUserController} from "./userSignUp";
import {signInUserController} from "./userLogin";
import { refreshTokenController } from "./refreshTokenController";
import {verifyOtpController} from "./verifyOtp";
import {resendOtpController} from "./resendOtp"

export const authUserSignUp = signUpUserController;
export const authUserSignIn  = signInUserController;
export const reqRefreshTokenController = refreshTokenController;
export const reqVerifyOtpController = verifyOtpController;
export const reqResendOtpController = resendOtpController;