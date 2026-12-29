// user authentication 
export const USER_SIGN_UP = '/sign-up';
export const USER_SIGN_IN = '/sign-in';
export const VERIFY_OTP = '/verify-otp';
export const RESEND_OTP = '/resend-otp';


// user
export const UPDATE_USER = '/update-user';
export const CHANGE_PASSWORD = '/change-password';
export const FORGOT_PASSWORD = '/user/forgot-password';
export const RESET_PASSWORD = '/user/reset-password';
export const LOGIN_USER = '/user/me';


// admin
export const CREATE_USER = '/user/create';
export const DEACTIVED_USER = '/user/deactivate';
export const MANAGE_ROLES = '/manage-roles';
export const CREATE_USER_GROUPS = '/create-user-groups';
export const UPDATE_USER_GROUPS = '/update-user-groups';
export const DELETE_USER_GROUPS = '/delete-user-groups';
export const GET_ALL_USER_GROUPS = '/get-all-user-groups';
export const APPROVE_USER_BY_ADMIN = '/user/approve-user-request/:userId';
export const GET_ALL_USERS = '/user/list';
export const UPDATE_USER_DETAILS = '/user/update/:userId';
export const CREATE_ADMIN_ORDER = '/order';
export const GET_ALL_ORDERS = '/order/list';
export const GET_ORDER_GENERATED_BY_USER = '/order/generated-by-user';
export const GET_SHIPPING_RATES = '/shipment/order/:orderId';
export const GET_SHIPPING_LABELS = '/order/labels';
export const UPDATE_ORDER_MANIFEST = '/order/manifest';
export const UPDATE_ORDER_OUT_BOUND = '/order/outbound';
export const UPDATE_SHIPMENT_STATUS_ADMIN = '/order/update-shipment-status';
export const UPDATE_PARTIAL_ORDER = '/order/update-partially'
export const UPDATE_ORDER_OUT_BOUND_TO_MANIFEST = '/order/outbound-to-manifest';
export const UPDATE_ORDER_MANUAL = '/order/manual';
export const MATCH_TRACKING_CODE = '/order/tracking/:trackingCode';
export const LIST_ALL_USERS_BILL = '/billing/list';
export const GET_ALL_DISCREPANCY_STAT = '/weight-discrepancy/statistics';
export const MAP_MANUAL_ORDERS = '/order/mapping';
export const IMPORT_MANUAL_ORDERS = '/order/import';
export const IMPORT_ORDERS = '/order/upload-orders';
export const UPDATE_TRACKING_NUM = '/order/:orderId'
export const MERGE_LABELS = '/merge-labels';
export const BADGE_COUNT = '/count';
export const CANCEL_ORDER_FOR_ADMIN = '/order/cancel/:orderId';
export const SEND_VERIFICATION_MAIL_TO_USER = '/send-verification-mail-to-user/:email';
export const VERIFY_ADDRESS = '/verify-address'



// tools
export const PINCODE_SERVICEABILITY = '/pincode-serviceability';
export const RATE_CALCULATOR = '/rate-calculator';

// weight discrepancy

export const FETCH_ALL_WEIGHT_DISCREPANCY = '/weight-discrepancy/list/:orderId?';
export const RESOLVE_WEIGHT_DISCREPANCY = '/weight-discrepancy/resolve/:orderId';


// invoice
export const GET_USER_WISE_INVOICE = '/get-user-wise-invoice';
export const MARK_PAID_INVOICE = '/mark-paid-invoice';
export const GET_USERS_UNESTIMATED = '/order/unestimated';
export const GET_ALL_USERS_UNESTIMATED = '/order/all/unestimated';
export const GET_ALL_USERS_ESTIMATED = '/order/all/estimated';
export const GET_USERS_ESTIMATED = '/order/estimated';
export const GET_ALL_ESTIMATED_UNESTIMATED_STAT = '/order/estimated-unestimated/statistics';




// billing 
export const GENERATE_BILLING = '/user/billing';
export const MARK_BILL_PAYMENT = '/user/billing/payment';
export const LIST_USERS_BILL = '/user/billing/list';

// token
export const REFRESH_TOKEN = '/refresh-token';

// Address 
export const CREATE_ADDRESS = '/user/address';
export const UPDATE_ADDRESS = '/user/address/:addressId';
export const DELETE_ADDRESS = '/user/address/:addressId';
export const RETRIEVE_ADDRESS = '/user/address/:addressId?';
export const SET_PRIMARY_ADDRESS = '/user/address/set-primary-address';

// Order 
export const CREATE_ORDER = '/create-order';
export const CREATE_USER_ORDER = '/user/order';
export const UPDATE_ORDER = '/user/order/:orderId';
export const DELETE_ORDER = '/user/order/:orderId';
export const LIST_STORE_ORDERS = '/user/order/:userId?';
export const GET_DAY_WISE_ORDERS = '/order/pickup'; // get order for delivery man
export const GET_ALL_ORDER_STAT = '/order/statistics';
export const CREATE_WEIGHT_DISCREPANCY = '/user/order/weight-discrepancy/:orderId';
export const CANCEL_USER_ORDER = '/user/order/cancel/:orderId';

// shipment
export const SELECT_SHIPPING_SERVICE = '/shipment/order/:orderId';
export const CREATE_USER_ORDER_SHIPMENT = '/user/shipment/order/:orderId';


// product
export const FETCH_PRODUCT = '/category/:productId?';
export const CREATE_PRODUCT = '/category';
export const UPDATE_PRODUCT = '/category/:categoryId';
export const DELETE_PRODUCT = '/delete-category';

// rate
export const LIST_SHIPPING_RATE = '/rate/list/:orderId';



// label
// export const CREATE_SHIPMENT_LABEL = '/create-shipment-label';
export const UPDATE_SHIPMENT_STATUS = '/user/order/:orderId/manifest/';
export const RETRIEVE_SHIPMENTS = '/retrieve-shipments';
export const CREATE_SHIPMENT_LABEL = '/user/order/label';


// RATES
export const CREATE_RATES = '/create-rate';
export const UPDATE_RATES = '/update-rate';
export const DELETE_RATES = '/delete-rate';
export const LIST_RATES = '/list-rate';


// webhook
export const EASYPOST_WEBHOOK = '/easypost';
export const SHIPPO_WEBHOOK = '/shippo';
export const GET_EASYPOST_WEBHOOK = '/events';