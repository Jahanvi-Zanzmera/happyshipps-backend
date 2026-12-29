import express from "express";
import multer from "multer";

// import middleware
import { isAdmin } from "../middleware/utils/adminMiddleware";
import { authenticateToken } from "../middleware/utils/authMiddleware";


// import routes 
import {
    CREATE_USER, CREATE_RATES, UPDATE_RATES, DELETE_RATES,
    DEACTIVED_USER, CREATE_USER_GROUPS, UPDATE_USER_GROUPS,
    DELETE_USER_GROUPS, GET_ALL_USER_GROUPS, APPROVE_USER_BY_ADMIN,
    GET_ALL_USERS, CREATE_PRODUCT, CREATE_ADMIN_ORDER, GET_ALL_ORDER_STAT,
    RESOLVE_WEIGHT_DISCREPANCY,
    FETCH_ALL_WEIGHT_DISCREPANCY,
    GET_ALL_ORDERS,
    GET_SHIPPING_RATES,
    GET_SHIPPING_LABELS,
    UPDATE_ORDER_MANIFEST,
    LIST_ALL_USERS_BILL,
    UPDATE_ORDER_MANUAL,
    GET_ALL_USERS_UNESTIMATED,
    GET_ALL_USERS_ESTIMATED,
    MARK_BILL_PAYMENT,
    GET_ALL_DISCREPANCY_STAT,
    MAP_MANUAL_ORDERS,
    IMPORT_MANUAL_ORDERS,
    LIST_RATES,
    UPDATE_TRACKING_NUM,
    UPDATE_ORDER_OUT_BOUND,
    UPDATE_ORDER_OUT_BOUND_TO_MANIFEST,
    MERGE_LABELS,
    UPDATE_SHIPMENT_STATUS_ADMIN,
    UPDATE_PARTIAL_ORDER,
    FETCH_PRODUCT,
    UPDATE_PRODUCT,
    DELETE_PRODUCT,
    BADGE_COUNT,
    GENERATE_BILLING,
    CANCEL_ORDER_FOR_ADMIN,
    SEND_VERIFICATION_MAIL_TO_USER,
    VERIFY_ADDRESS,
    UPDATE_USER_DETAILS,
    IMPORT_ORDERS,
    MATCH_TRACKING_CODE,
    GET_ORDER_GENERATED_BY_USER
} from "./routesEndpoints";

// import controller
import {
    reqCreateUserController, reqUpdateUserStatusController, reqCreateUserGroupController,
    reqUpdateUserGroupController, reqDeleteUserGroupController, reqGetUserGroupsController, reqApproveUserController,
    reqGetAllOrderStatsController,
    reqGetAllOrderController,
    reqManifestOrders,
    reqManualOrders,
    reqMapManualOrders,
    reqImportManualOrders,
    reqUpdateTrackingNumController,
    reqOrderOutBound,
    reqOrderOutBoundToManifest,
    reqUpdateShipmentStatus,
    reqUpdateUserOrderDetails,
    reqSendVerificationMailToUser,
    reqWeightiDisAndUserCount,
    reqUpdateUserDetails,
    reqGetOrderGeneratedGroupByUserController
}
    from "../controller/admin";

import { reqCreateRate, reqUpdateRate, reqDeleteRates, reqGetAllRates } from "../controller/rates";

// import validation
import {
    AdminUserValidation, validateUserStatusUpdate, validateCreateUserGroup,
    updateUserGroupValidation, deleteUserGroupValidation, getUserGroupsValidation, requireUserIdWithApproval,
    getAllOrdersValidation
} from "../middleware/validations/adminValidation";

import { rateValidationRules, validMongoDBID, rateDeleteValidation } from "../middleware/validations/ratesValidation";
import { reqGetUsersController } from "../controller/user";
import { getUsersValidation } from "../middleware/validations/userValidation";
import { reqCreateProductController, reqDeleteProductController, reqFetchProductController, reqUpdateProductController } from "../controller/product";
import { createProductValidation, productValidation } from "../middleware/validations/productValidation";
import { reqCancelOrderForAdmin, reqCreateOrderController, reqGetShippingServiceRatesForAdmin, reqImportOrdersController } from "../controller/order";
import { createUserOrderShipmentValidation, resolveWeightDiscrepancyValidation } from "../middleware/validations/shippingValidation";
import { reqFetchAllDiscrepancyStats, reqFetchAllWeightDiscrepancyController, reqResolveWeightDiscrepancyController } from "../controller/shipping";
import { reqGetShippingLabels, reqMatchTrackingCodeController } from "../controller/label";
import { reqGenerateBillingController, reqListAllUsersBillsForAdmin, reqMarkPaidUnpaidUserBills } from "../controller/billing";
import { reqListAllEstimatedForAdmin, reqListAllUsersEstimated } from "../controller/invoice";


import { mergePdfLabels } from '../controller/label/proxy';
import { validateMergeRequest } from '../middleware/validations/proxyValidation';
import { reqVarifyAddressController } from "../controller/address";

const router = express.Router();

// Create specialized middleware for large payload endpoints with a higher limit (100MB)
const largePayloadMiddleware = express.json({ limit: '100mb' });

// Configure multer with larger file size limits for imports
const storage = multer.memoryStorage();
const uploadMiddleware = multer({
    storage: storage,
    limits: {
        fileSize: 100 * 1024 * 1024, // 100MB
        files: 1
    }
});

router.get('/admin', (req, res) => {
    res.send('Welcome to HappyShips API!, Admin Access Only');
});

router.post(CREATE_USER, authenticateToken, isAdmin, AdminUserValidation, reqCreateUserController);


router.post(CREATE_RATES, authenticateToken, isAdmin, reqCreateRate);
router.put(UPDATE_RATES, authenticateToken, isAdmin, reqUpdateRate);
router.delete(DELETE_RATES, authenticateToken, isAdmin, rateDeleteValidation, reqDeleteRates);
router.get(LIST_RATES, authenticateToken, isAdmin, reqGetAllRates);





router.post(VERIFY_ADDRESS, authenticateToken, isAdmin, reqVarifyAddressController);
router.post(DEACTIVED_USER, authenticateToken, isAdmin, validateUserStatusUpdate, reqUpdateUserStatusController);
router.post(CREATE_USER_GROUPS, authenticateToken, isAdmin, validateCreateUserGroup, reqCreateUserGroupController);
router.post(UPDATE_USER_GROUPS, authenticateToken, isAdmin, updateUserGroupValidation, reqUpdateUserGroupController);
router.post(DELETE_USER_GROUPS, authenticateToken, isAdmin, deleteUserGroupValidation, reqDeleteUserGroupController);
router.get(GET_ALL_USER_GROUPS, authenticateToken, isAdmin, getUserGroupsValidation, reqGetUserGroupsController);
router.post(APPROVE_USER_BY_ADMIN, authenticateToken, isAdmin, requireUserIdWithApproval, reqApproveUserController);

// user 
router.get(GET_ALL_USERS, authenticateToken, getUsersValidation, reqGetUsersController);
router.get(BADGE_COUNT, authenticateToken, isAdmin, getUsersValidation, reqWeightiDisAndUserCount);
router.get(SEND_VERIFICATION_MAIL_TO_USER, authenticateToken, isAdmin, reqSendVerificationMailToUser);
router.post(UPDATE_USER_DETAILS, authenticateToken, isAdmin, reqUpdateUserDetails);

// product
router.post(CREATE_PRODUCT, authenticateToken, isAdmin, reqCreateProductController);
router.put(UPDATE_PRODUCT, authenticateToken, isAdmin, reqUpdateProductController);
router.delete(DELETE_PRODUCT, authenticateToken, isAdmin, reqDeleteProductController);
router.get(FETCH_PRODUCT, productValidation, reqFetchProductController);

// order
router.post(CREATE_ADMIN_ORDER, authenticateToken, isAdmin, reqCreateOrderController);
// Use uploadMiddleware for file uploads with increased limits
router.post(IMPORT_ORDERS, authenticateToken, isAdmin, uploadMiddleware.single('file'), reqImportOrdersController);
router.post(MAP_MANUAL_ORDERS, authenticateToken, isAdmin, reqMapManualOrders);
// Apply special middleware for import manual orders to handle large payloads
router.post(IMPORT_MANUAL_ORDERS, largePayloadMiddleware, authenticateToken, isAdmin, reqImportManualOrders);
router.post(CANCEL_ORDER_FOR_ADMIN, authenticateToken, isAdmin, reqCancelOrderForAdmin);
router.get(GET_ALL_ORDER_STAT, authenticateToken, isAdmin, reqGetAllOrderStatsController);
router.get(GET_ALL_ORDERS, authenticateToken, isAdmin, getAllOrdersValidation, reqGetAllOrderController);
router.get(GET_ORDER_GENERATED_BY_USER, authenticateToken, isAdmin, reqGetOrderGeneratedGroupByUserController);




// weight discrepancy
router.post(RESOLVE_WEIGHT_DISCREPANCY, authenticateToken, isAdmin, resolveWeightDiscrepancyValidation, reqResolveWeightDiscrepancyController);
router.get(FETCH_ALL_WEIGHT_DISCREPANCY, authenticateToken, isAdmin, reqFetchAllWeightDiscrepancyController);
router.get(GET_ALL_DISCREPANCY_STAT, authenticateToken, isAdmin, reqFetchAllDiscrepancyStats);

// labels 

router.post(GET_SHIPPING_LABELS, authenticateToken, isAdmin, reqGetShippingLabels)
router.post(MATCH_TRACKING_CODE, authenticateToken, isAdmin, reqMatchTrackingCodeController)

// manifest order
router.post(UPDATE_ORDER_MANIFEST, authenticateToken, isAdmin, reqManifestOrders)
router.post(UPDATE_ORDER_MANUAL, authenticateToken, isAdmin, reqManualOrders)
router.post(UPDATE_ORDER_OUT_BOUND, authenticateToken, isAdmin, reqOrderOutBound)
router.post(UPDATE_ORDER_OUT_BOUND_TO_MANIFEST, authenticateToken, isAdmin, reqOrderOutBoundToManifest);
router.post(UPDATE_SHIPMENT_STATUS_ADMIN, authenticateToken, isAdmin, reqUpdateShipmentStatus);
router.post(UPDATE_PARTIAL_ORDER, authenticateToken, isAdmin, reqUpdateUserOrderDetails);
router.post(UPDATE_TRACKING_NUM, authenticateToken, isAdmin, reqUpdateTrackingNumController);

// get rates
router.post(GET_SHIPPING_RATES, authenticateToken, isAdmin, createUserOrderShipmentValidation, reqGetShippingServiceRatesForAdmin)

// billing 
router.get(GENERATE_BILLING, authenticateToken, isAdmin, reqGenerateBillingController);
router.get(LIST_ALL_USERS_BILL, authenticateToken, isAdmin, reqListAllUsersBillsForAdmin);
router.post(MARK_BILL_PAYMENT, authenticateToken, isAdmin, reqMarkPaidUnpaidUserBills)

// invoices 
router.get(GET_ALL_USERS_UNESTIMATED, authenticateToken, isAdmin, reqListAllEstimatedForAdmin);
router.get(GET_ALL_USERS_ESTIMATED, authenticateToken, isAdmin, reqListAllUsersEstimated);


router.post(MERGE_LABELS, validateMergeRequest, mergePdfLabels);




export const adminRoutes = router;