import express from "express";

// import Endpoints
import { REFRESH_TOKEN, CREATE_ORDER, CREATE_SHIPMENT_LABEL, UPDATE_SHIPMENT_STATUS, DELETE_ORDER, UPDATE_ORDER, RETRIEVE_ADDRESS, RETRIEVE_SHIPMENTS, LIST_STORE_ORDERS, UPDATE_USER, CHANGE_PASSWORD, UPDATE_ADDRESS, DELETE_ADDRESS, CREATE_ADDRESS, VERIFY_OTP, RESEND_OTP, GET_ALL_USERS, GET_DAY_WISE_ORDERS, MANAGE_ROLES, GET_USER_WISE_INVOICE, MARK_PAID_INVOICE, GENERATE_BILLING, RESET_PASSWORD, FORGOT_PASSWORD, SELECT_SHIPPING_SERVICE, LIST_SHIPPING_RATE, CREATE_USER_ORDER, FETCH_PRODUCT, LOGIN_USER, GET_ALL_ORDER_STAT, CREATE_USER_ORDER_SHIPMENT, CREATE_WEIGHT_DISCREPANCY, PINCODE_SERVICEABILITY, RATE_CALCULATOR, GET_USERS_UNESTIMATED, GET_USERS_ESTIMATED, GET_ALL_ESTIMATED_UNESTIMATED_STAT, LIST_USERS_BILL, SET_PRIMARY_ADDRESS, CANCEL_USER_ORDER } from "./routesEndpoints";

// import validation
import {
    changePasswordValidation, getUsersValidation,
    forgotPasswordValidation, resetPasswordValidation
} from "../middleware/validations/userValidation";

import {
    validateAddress, retrieveAddressesValidator,
    validateUpdateDeliveryAddress, validateDeleteDeliveryAddress
} from "../middleware/validations/addressValidation";

import { authenticateToken } from "../middleware/utils/authMiddleware";
import { checkRole } from "../middleware/utils/checkRole";

import {
    createOrderValidator,createUserOrderValidation, 
    validateDayWiseOrder, validateFetchAllOrders, updateOrderValidation, requireOrderIdInParam
} from "../middleware/validations/ordervalidation";

import {validOrderId,validOrderIdInQuery, validateRetrieveShipments }
    from "../middleware/validations/shipmentValidation";

// import { validateOrder } from "../controller/order/createOrderController_OLD";

import { validateRoles } from "../middleware/validations/adminValidation";

import { invoiceValidation } from "../middleware/validations/invoiceValidation";

import { createUserOrderShipmentValidation, resolveWeightDiscrepancyValidation, selectShippingServiceValidation } from "../middleware/validations/shippingValidation";

// import controller
import {
    reqRefreshTokenController, reqVerifyOtpController,
    reqResendOtpController
} from "../controller/authentication";

import {
    reqUpdateUserController,
    reqChangePasswordController, reqGetUsersController,
    reqForgotPasswordController, reqResetPasswordController,
    reqGetLoginUserController
} from "../controller/user";

import {
    reqCreateOrderController, reqDeleteOrderController,
    reqUpdateOrderController,
    reqFetchAllOrdersController,
    reqGetDayWiseOrdersController,
    reqCreateUserOrderController,
    reqGetAllOrderStatController,
    reqCreateUserOrderShipmenController,
    reqCancelUserOrder,
} from "../controller/order";

import {
     reqUpdateShipmentStatusController,
    reqCreateShipmentLableController
}
    from "../controller/label";

import {
    reqUpdateAddressController, reqDeleteAddressController, 
    reqRetrieveAddressesController, reqCreateAddressController,
    reqSetPrimaryAddressController
} from "../controller/address";


import { reqCheckUserRoles } from "../controller/admin/index";

import { reqRetrieveInvoicesController, reqMarkInvoiceAsPaidController, reqListAllUsersUnestimated, reqListUserEstimated, reqGetEstimatedUnEstimatedStats } from "../controller/invoice";

import { reqGenerateBillingController, reqListAllUserBill } from "../controller/billing";

import {reqCheckAndCreateWeightDiscrepancy, reqFetchShippingRatesController, reqSelectShippingService } from "../controller/shipping";
import { reqFetchProductController } from "../controller/product";


import { productValidation } from "../middleware/validations/productValidation";
import { reqPincodeService, reqRateCalculator } from "../controller/tools";
import { rateCalculatorValidation } from "../middleware/validations/ratesValidation";

const router = express.Router();


router.get("/welcome", (req, res) => {
    return res.status(200).json({
        message: "Welcome to HappyShips API! ✨",
    });
});

router.post("/post", (req, res) => {
    return res.status(200).json({
        message: "Welcome to HappyShips API! ✨",
    });
});

// router.post(REFRESH_TOKEN, reqRefreshTokenController);
router.post(VERIFY_OTP, reqVerifyOtpController);
router.post(RESEND_OTP, reqResendOtpController);
router.post(FORGOT_PASSWORD, forgotPasswordValidation, reqForgotPasswordController);
router.post(RESET_PASSWORD, resetPasswordValidation, reqResetPasswordController);
router.get(GET_ALL_USERS, authenticateToken, getUsersValidation, reqGetUsersController);

// ROLES
router.post(MANAGE_ROLES, validateRoles, checkRole('admin'), reqCheckUserRoles);

// USER ROUTES 
router.patch(UPDATE_USER, authenticateToken, reqUpdateUserController);
router.patch(CHANGE_PASSWORD, authenticateToken, changePasswordValidation, reqChangePasswordController);
router.get(LOGIN_USER, authenticateToken, reqGetLoginUserController);

// address routed
router.get(RETRIEVE_ADDRESS, authenticateToken, retrieveAddressesValidator, reqRetrieveAddressesController);
router.post(CREATE_ADDRESS, authenticateToken, validateAddress, reqCreateAddressController);
router.post(SET_PRIMARY_ADDRESS, authenticateToken, reqSetPrimaryAddressController);
router.patch(UPDATE_ADDRESS, authenticateToken, validateUpdateDeliveryAddress, reqUpdateAddressController);
router.delete(DELETE_ADDRESS, authenticateToken, validateDeleteDeliveryAddress, reqDeleteAddressController);

// order 
router.post(CREATE_ORDER, authenticateToken, reqCreateOrderController);
router.post(CREATE_USER_ORDER, authenticateToken,createUserOrderValidation, reqCreateUserOrderController);
router.patch(UPDATE_ORDER, authenticateToken, reqUpdateOrderController);
router.delete(DELETE_ORDER, authenticateToken, requireOrderIdInParam, reqDeleteOrderController);
router.get(LIST_STORE_ORDERS, authenticateToken, validateFetchAllOrders, reqFetchAllOrdersController);
router.get(GET_DAY_WISE_ORDERS, validateDayWiseOrder, reqGetDayWiseOrdersController);
router.get(GET_ALL_ORDER_STAT, authenticateToken, reqGetAllOrderStatController);
router.post(CREATE_USER_ORDER_SHIPMENT, authenticateToken, createUserOrderShipmentValidation, reqCreateUserOrderShipmenController);
router.post(CANCEL_USER_ORDER, authenticateToken, reqCancelUserOrder);



// shipment-service
router.post(SELECT_SHIPPING_SERVICE, authenticateToken, selectShippingServiceValidation, reqSelectShippingService);

// product


// shipping-rate
router.get(LIST_SHIPPING_RATE, authenticateToken, validOrderIdInQuery, reqFetchShippingRatesController);

// shipment label 
router.post(CREATE_SHIPMENT_LABEL, authenticateToken, reqCreateShipmentLableController);
router.post(UPDATE_SHIPMENT_STATUS, authenticateToken, validOrderIdInQuery, reqUpdateShipmentStatusController);


// invoice
router.get(GET_USER_WISE_INVOICE, authenticateToken, reqRetrieveInvoicesController);
router.get(MARK_PAID_INVOICE, authenticateToken, invoiceValidation, reqMarkInvoiceAsPaidController);
router.get(GET_USERS_UNESTIMATED, authenticateToken, reqListAllUsersUnestimated);
router.get(GET_USERS_ESTIMATED, authenticateToken, reqListUserEstimated);

// Billing

router.get(GET_ALL_ESTIMATED_UNESTIMATED_STAT, authenticateToken, reqGetEstimatedUnEstimatedStats);
router.get(LIST_USERS_BILL, authenticateToken, reqListAllUserBill);

// weight discrepancy
router.post(CREATE_WEIGHT_DISCREPANCY, authenticateToken, reqCheckAndCreateWeightDiscrepancy);


// pinocde 
router.get(PINCODE_SERVICEABILITY, reqPincodeService);
router.post(RATE_CALCULATOR, rateCalculatorValidation, reqRateCalculator);



export const data = router;