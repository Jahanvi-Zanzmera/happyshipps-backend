import express from "express";

// import Endpoints
import { USER_SIGN_UP, USER_SIGN_IN, REFRESH_TOKEN} from "./routesEndpoints";

// import validation
import {
    validateUser, validateUserCredentials
} from "../middleware/validations/userValidation";

// import controller
import {
    authUserSignUp, authUserSignIn,
    reqRefreshTokenController,
} from "../controller/authentication";


const router = express.Router();

// Authentication routes
router.post(USER_SIGN_UP, validateUser, authUserSignUp);
router.post(USER_SIGN_IN, validateUserCredentials, authUserSignIn);
router.post(REFRESH_TOKEN, reqRefreshTokenController);


export const data = router;