import { Router } from 'express';
import { PICKUP_STAFF } from '../constants/roles';
import * as addresses from '../controllers/addressController';
import * as auth from '../controllers/authController';
import * as billing from '../controllers/billingController';
import * as labels from '../controllers/labelController';
import * as orders from '../controllers/orderController';
import * as shipping from '../controllers/shippingController';
import * as users from '../controllers/userController';
import { authenticate, requireAdmin, requireRole } from '../middleware/authenticate';
import { publicLimiter, sensitiveLimiter } from '../middleware/rateLimit';
import { validate } from '../middleware/validate';
import * as addressRules from '../validations/addressValidation';
import * as billingRules from '../validations/billingValidation';
import { rateCalculatorRules } from '../validations/catalogueValidation';
import * as orderRules from '../validations/orderValidation';
import * as userRules from '../validations/userValidation';

export const customerRoutes = Router();

// --- Public ---------------------------------------------------------------------------------------------------------
customerRoutes.get('/welcome', (_req, res) => {
  res.json({ success: true, message: 'Welcome to HappyShips API! ✨' });
});
customerRoutes.post('/verify-otp', sensitiveLimiter, validate(userRules.verifyOtpRules), auth.verifyOtp);
customerRoutes.post('/resend-otp', sensitiveLimiter, validate(userRules.emailRules), auth.resendOtp);
customerRoutes.post('/user/forgot-password', sensitiveLimiter, validate(userRules.emailRules), auth.forgotPassword);
customerRoutes.post(
  '/user/reset-password',
  sensitiveLimiter,
  validate(userRules.resetPasswordRules),
  auth.resetPassword,
);
customerRoutes.get('/pincode-serviceability', publicLimiter, shipping.listCountryRates);
customerRoutes.post('/rate-calculator', publicLimiter, validate(rateCalculatorRules), shipping.calculateRates);

// --- Everything below needs a signed-in user -------------------------------------------------------------------------
customerRoutes.use(authenticate);

// Account
customerRoutes.get('/user/me', users.getMe);
customerRoutes.patch('/update-user', validate(userRules.updateProfileRules), users.updateMe);
customerRoutes.patch('/change-password', validate(userRules.changePasswordRules), auth.changePassword);

// Addresses
customerRoutes.get('/user/address/:addressId?', validate(addressRules.listAddressesRules), addresses.getAddresses);
customerRoutes.post('/user/address', validate(addressRules.createAddressRules), addresses.createAddress);
customerRoutes.post(
  '/user/address/set-primary-address',
  validate(addressRules.primaryAddressRules),
  addresses.setPrimaryAddress,
);
customerRoutes.patch('/user/address/:addressId', validate(addressRules.updateAddressRules), addresses.updateAddress);
customerRoutes.delete('/user/address/:addressId', validate(addressRules.addressIdRules), addresses.deleteAddress);

// Orders
customerRoutes.post('/user/order', validate(orderRules.placeOrderRules), orders.placeOrder);
customerRoutes.post('/user/order/label', validate(orderRules.orderIdsRules), labels.getMyLabels);
customerRoutes.post('/user/order/cancel/:orderId', validate(orderRules.orderIdRules), orders.cancelOrder);
customerRoutes.post(
  '/user/order/weight-discrepancy/:orderId',
  validate(orderRules.checkWeightRules),
  shipping.checkWeight,
);
customerRoutes.post('/user/order/:orderId/manifest', validate(orderRules.confirmPickupRules), orders.confirmPickup);
customerRoutes.patch('/user/order/:orderId', validate(orderRules.updateOrderRules), orders.updateOrder);
customerRoutes.delete('/user/order/:orderId', validate(orderRules.orderIdRules), orders.deleteOrder);
customerRoutes.get('/user/order/:userId?', validate(orderRules.listOrdersRules), orders.listOrders);
customerRoutes.get('/order/statistics', orders.getStatistics);
customerRoutes.get('/order/estimated', validate(orderRules.listEstimatesRules), orders.listMyEstimatedOrders);
customerRoutes.get('/order/unestimated', validate(orderRules.listEstimatesRules), orders.listMyUnestimatedOrders);
customerRoutes.get('/order/estimated-unestimated/statistics', orders.getFreightStatistics);

// Shipping
customerRoutes.post(
  '/user/shipment/order/:orderId',
  validate(orderRules.customerRatesRules),
  shipping.quoteCustomerRates,
);
customerRoutes.post('/shipment/order/:orderId', validate(orderRules.selectServiceRules), shipping.selectService);
customerRoutes.get('/rate/list/:orderId', validate(orderRules.orderIdRules), shipping.listStoredRates);

// Billing
customerRoutes.get('/user/billing/list', validate(billingRules.listBillsRules), billing.listMyBills);
customerRoutes.get('/get-user-wise-invoice', validate(billingRules.listInvoicesRules), billing.listInvoices);

// --- Staff routes that clients call without the /admin prefix ---------------------------------------------------------
customerRoutes.get(
  '/order/pickup',
  requireRole(PICKUP_STAFF),
  validate(orderRules.listPickupsRules),
  orders.listPickups,
);
customerRoutes.get('/user/list', requireAdmin, validate(userRules.listUsersRules), users.listUsers);
customerRoutes.post('/manage-roles', requireAdmin, validate(userRules.manageRoleRules), users.setRole);
customerRoutes.post('/create-order', requireAdmin, validate(orderRules.purchaseLabelRules), shipping.purchaseLabel);
customerRoutes.get('/mark-paid-invoice', requireAdmin, validate(billingRules.invoiceIdRules), billing.markInvoicePaid);
