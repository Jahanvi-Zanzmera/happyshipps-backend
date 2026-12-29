

import { updateUserController } from "./updateUserController";
import {changePasswordController} from "./changePasswordController";
import {getUsersController} from "./getUsersController";
import { resetPasswordController } from "./resetPasswordController";
import { forgotPasswordController } from "./forgotPasswordController";
import { getLoginUserController } from "./getLoginUserController";





export const reqUpdateUserController = updateUserController;
export const reqChangePasswordController = changePasswordController;
export const reqGetUsersController = getUsersController;
export const reqResetPasswordController = resetPasswordController;
export const reqForgotPasswordController = forgotPasswordController;
export const reqGetLoginUserController = getLoginUserController;

