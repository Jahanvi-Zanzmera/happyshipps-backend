import { Router } from 'express';
import * as addresses from '../controllers/addressController';
import * as auth from '../controllers/authController';
import * as billing from '../controllers/billingController';
import * as categories from '../controllers/categoryController';
import * as fulfilment from '../controllers/fulfilmentController';
import * as labels from '../controllers/labelController';
import * as orders from '../controllers/orderController';
import * as rates from '../controllers/rateController';
import * as shipping from '../controllers/shippingController';
import * as groups from '../controllers/userGroupController';
import * as users from '../controllers/userController';
import { authenticate, requireAdmin } from '../middleware/authenticate';
import { parseLargeBody } from '../middleware/bodyParsers';
import { uploadImage, uploadSpreadsheet } from '../middleware/upload';
import { validate } from '../middleware/validate';
import { verifyAddressRules } from '../validations/addressValidation';
import * as billingRules from '../validations/billingValidation';
import * as catalogueRules from '../validations/catalogueValidation';
import * as orderRules from '../validations/orderValidation';
import * as groupRules from '../validations/userGroupValidation';
import * as userRules from '../validations/userValidation';

export const adminRoutes = Router();

// Product categories are public: visitors choose one in the rate calculator.
adminRoutes.get('/category/:productId?', validate(catalogueRules.getCategoryRules), categories.getCategories);

// --- Everything below is for administrators only ----------------------------------------------------------------------
adminRoutes.use(authenticate, requireAdmin);

// Users
adminRoutes.get('/count', users.getPendingCounts);
adminRoutes.get('/user/list', validate(userRules.listUsersRules), users.listUsers);
adminRoutes.post('/user/create', validate(userRules.createUserRules), users.createUser);
adminRoutes.post('/user/deactivate', validate(userRules.setActiveRules), users.setActive);
adminRoutes.post('/user/approve-user-request/:userId', validate(userRules.approvalRules), users.decideApproval);
adminRoutes.post('/user/update/:userId', validate(userRules.updateAccountRules), users.updateAccount);
adminRoutes.get('/send-verification-mail-to-user/:email', auth.sendVerificationMail);

// User groups
adminRoutes.get('/get-all-user-groups', validate(groupRules.listGroupsRules), groups.listGroups);
adminRoutes.post('/create-user-groups', validate(groupRules.createGroupRules), groups.createGroup);
adminRoutes.post('/update-user-groups', validate(groupRules.updateGroupRules), groups.updateGroup);
adminRoutes.post('/delete-user-groups', validate(groupRules.deleteGroupRules), groups.deleteGroup);

// Catalogue
adminRoutes.post('/category', validate(catalogueRules.createCategoryRules), categories.createCategory);
adminRoutes.put('/category/:categoryId', validate(catalogueRules.updateCategoryRules), categories.updateCategory);
adminRoutes.delete('/delete-category', validate(catalogueRules.deleteByIdsRules), categories.deleteCategories);
adminRoutes.get('/list-rate', rates.listRates);
adminRoutes.post('/create-rate', uploadImage, rates.createRates);
adminRoutes.put('/update-rate', uploadImage, rates.updateRate);
adminRoutes.delete('/delete-rate', validate(catalogueRules.deleteByIdsRules), rates.deleteRates);

// Order lists
adminRoutes.get('/order/list', validate(orderRules.listAdminOrdersRules), fulfilment.listOrders);
adminRoutes.get(
  '/order/generated-by-user',
  validate(orderRules.listGeneratedOrdersRules),
  fulfilment.listGeneratedOrders,
);
adminRoutes.get('/order/statistics', fulfilment.getStatistics);
adminRoutes.get('/order/all/estimated', validate(orderRules.listEstimatesRules), orders.listAllEstimatedOrders);
adminRoutes.get('/order/all/unestimated', validate(orderRules.listEstimatesRules), orders.listAllUnestimatedOrders);

// Fulfilment
adminRoutes.post('/order', validate(orderRules.purchaseLabelRules), shipping.purchaseLabel);
adminRoutes.post('/order/upload-orders', uploadSpreadsheet, fulfilment.importSpreadsheet);
adminRoutes.post(
  '/order/import',
  parseLargeBody,
  validate(orderRules.importOrdersRules),
  fulfilment.importManualOrders,
);
adminRoutes.post('/order/mapping', parseLargeBody, validate(orderRules.mapOrdersRules), fulfilment.mapManualOrders);
adminRoutes.post('/order/manual', validate(orderRules.orderIdsRules), fulfilment.createManualOrders);
adminRoutes.post('/order/labels', validate(orderRules.orderIdsRules), labels.listCarrierLabels);
adminRoutes.post('/order/manifest', validate(orderRules.orderIdsRules), fulfilment.manifestOrders);
adminRoutes.post('/order/outbound', validate(orderRules.orderIdsRules), fulfilment.sendOutbound);
adminRoutes.post('/order/outbound-to-manifest', validate(orderRules.orderIdsRules), fulfilment.returnToManifest);
adminRoutes.post(
  '/order/update-shipment-status',
  validate(orderRules.shipmentStatusRules),
  fulfilment.updateShipmentStatus,
);
adminRoutes.post('/order/update-partially', validate(orderRules.adjustOrderRules), fulfilment.adjustOrder);
adminRoutes.post('/order/cancel/:orderId', validate(orderRules.orderIdRules), fulfilment.cancelOrder);
adminRoutes.post('/order/tracking/:trackingCode', fulfilment.manifestByTrackingCode);
// Keep this last of the `/order/*` routes: it would match any single segment.
adminRoutes.post('/order/:orderId', validate(orderRules.updateTrackingRules), fulfilment.updateTracking);
adminRoutes.post('/verify-address', validate(verifyAddressRules), addresses.verifyAddress);
adminRoutes.post('/merge-labels', validate(orderRules.mergeLabelsRules), labels.mergeLabels);

// Shipping
adminRoutes.post('/shipment/order/:orderId', validate(orderRules.carrierRatesRules), shipping.quoteCarrierRates);
adminRoutes.get('/weight-discrepancy/statistics', shipping.getDiscrepancyStatistics);
adminRoutes.get(
  '/weight-discrepancy/list/:orderId?',
  validate(orderRules.listDiscrepanciesRules),
  shipping.listDiscrepancies,
);
adminRoutes.post(
  '/weight-discrepancy/resolve/:orderId',
  validate(orderRules.resolveDiscrepancyRules),
  shipping.resolveDiscrepancy,
);

// Billing. Generation is a GET for compatibility with existing clients.
adminRoutes.get('/user/billing', validate(billingRules.generateBillsRules), billing.generateBills);
adminRoutes.get('/billing/list', validate(billingRules.listBillsRules), billing.listAllBills);
adminRoutes.post('/user/billing/payment', validate(billingRules.recordPaymentRules), billing.recordPayment);
