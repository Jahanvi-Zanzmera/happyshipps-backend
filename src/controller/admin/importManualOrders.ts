import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { JwtPayload } from 'jsonwebtoken';
import { validationResult } from 'express-validator';
import axios from 'axios';

import AdminOrder from '../../models/adminOrderModel';
import Order from '../../models/orderModel';
import Address from '../../models/addressModel';
import BillingModel from '../../models/billingModels';
import { EASYPOST_BASE_URL } from '../../service/shippingServices/index';
import { generateShipmentLabel } from '../label/labelGenerator';
import { uploadToS3 } from '../../service/aws/s3Service';

// Cache for primary pickup addresses to avoid repeated DB queries
const userPickupAddressCache = new Map<string, { id: string | null, data: any | null }>();

/**
 * Helper function to get primary pickup address for a user
 */
async function getPrimaryPickupAddress(userId: string | mongoose.Types.ObjectId, session: mongoose.ClientSession | null = null): Promise<{ id: string | null, data: any | null }> {
    const userIdStr = userId.toString();

    // Check cache first
    if (userPickupAddressCache.has(userIdStr)) {
        return userPickupAddressCache.get(userIdStr) || { id: null, data: null };
    }

    // Set up query options
    const queryOptions = session ? { session } : {};

    // Find primary pickup address
    const pickupAddress = await Address.findOne({
        userId,
        addressType: 'PICKUP',
        isPrimary: true,
        isDeleted: false
    }, null, queryOptions);

    const result = {
        id: pickupAddress?.serviceId || null,
        data: pickupAddress?.serviceData || null
    };

    // Cache the result
    userPickupAddressCache.set(userIdStr, result);

    return result;
}

/**
 * Helper function to safely handle session cleanup
 * Prevents errors when ending sessions that might already be ended or aborted
 */
function safelyEndSession(session: mongoose.ClientSession | null): void {
    if (!session) return;

    try {
        if (session && typeof session.endSession === 'function') {
            try {
                // Only abort if session has an active transaction
                if (typeof session.inTransaction === 'function' &&
                    session.inTransaction() &&
                    typeof session.abortTransaction === 'function') {
                    session.abortTransaction().catch((err: any) => {
                        // Silently catch abort errors - session might already be aborted
                        // console.log("Abort transaction warning (not critical):", err.message);
                    });
                }
            } catch (abortErr: any) {
                // Ignore abort errors
                // console.log("Abort transaction warning (not critical):", abortErr.message);
            } finally {
                // Always try to end session regardless of abort errors
                try {
                    session.endSession();
                } catch (endErr) {
                    console.error('Error ending session:', endErr);
                }
            }
        }
    } catch (err) {
        console.error('Error in safelyEndSession:', err);
    }
}

/**
 * Helper function to execute a function with retries
 * Useful for handling transient errors like duplicate keys
 */
async function withRetry<T>(
    operation: () => Promise<T>,
    maxRetries: number = 5,
    delayMs: number = 500
): Promise<T> {
    let lastError: any;
    let session: mongoose.mongo.ClientSession | null = null;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            // Clean up any existing session from previous attempts
            if (session) {
                safelyEndSession(session);
                session = null;
            }

            return await operation();
        } catch (error: any) {
            lastError = error;

            // Check if error is retryable (like duplicate key)
            const isRetryable =
                error.message?.includes('dup key') ||
                error.message?.includes('duplicate key') ||
                error.code === 11000 ||
                error.message?.includes('Transaction has been aborted') ||
                error.message?.includes('TransientTransactionError') ||
                error.message?.includes('NoSuchTransaction') ||
                error.code === 251 ||
                (error.errorLabels &&
                    (error.errorLabels.includes('TransientTransactionError') ||
                        error.errorLabels.includes('UnknownTransactionCommitResult')));

            if (!isRetryable) {
                throw error; // If not retryable, rethrow immediately
            }

            // console.log(`Attempt ${attempt + 1} failed, retrying after ${delayMs}ms:`, error.message);

            // Ensure any existing session from the error is properly cleaned up
            if (error.session) {
                safelyEndSession(error.session);
            }

            // Wait before retry with exponential backoff
            await new Promise(resolve => setTimeout(resolve, delayMs * Math.pow(2, attempt)));
        }
    }

    // If we exhaust all retries, throw the last error
    throw lastError;
}

function generateOrderId(): string {
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_${randomDigits}`;
}

/**
 * Generate a unique order ID that won't conflict with existing IDs
 * Uses timestamp + random number to ensure global uniqueness
 */
async function generateUniqueOrderId(session: mongoose.ClientSession | null = null): Promise<string> {
    // Combine timestamp and random to ensure global uniqueness
    // Use last 3 digits of timestamp + 4 digit random number = 7 digits total
    const timestamp = Date.now().toString().slice(-3);
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const orderId = `HS_${timestamp}${randomDigits}`;

    // Check if this ID already exists in the database
    const queryOptions = session ? { session } : {};
    const existingOrder = await Order.findById(orderId, null, queryOptions);

    // If ID already exists (extremely unlikely but possible), generate a new one recursively
    if (existingOrder) {
        // console.log(`Order ID ${orderId} already exists, generating a new one...`);
        // Wait a millisecond to ensure a different timestamp
        await new Promise(resolve => setTimeout(resolve, 1));
        return generateUniqueOrderId(session);
    }

    return orderId;
}

/**
 * Create an address in EasyPost with retries and timeout
 * @param addressData 
 * @returns 
 */
async function createEasyPostAddress(addressData: any) {
    const maxRetries = 3;
    const timeoutMs = 5000; // 5 second timeout

    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            const response = await axios.post(`${EASYPOST_BASE_URL}/addresses`, addressData, {
                headers: {
                    'Authorization': `Bearer ${process.env.EASYPOST_PROD_API_KEY}`,
                    'Content-Type': 'application/json'
                },
                timeout: timeoutMs
            });
            return response.data;
        } catch (error: any) {
            // Check if this is the last attempt
            if (attempt === maxRetries - 1) {
                // console.error('Error creating EasyPost address after retries:', error);
                throw new Error('Failed to create address in EasyPost after multiple attempts');
            }

            // Otherwise retry after delay
            // console.log(`EasyPost address creation attempt ${attempt + 1} failed, retrying...`);
            await new Promise(resolve => setTimeout(resolve, 500 * Math.pow(2, attempt)));
        }
    }

    // This shouldn't be reachable with the throw in the loop, but TypeScript wants a return
    throw new Error('Failed to create address in EasyPost');
}

/**
 * Calculate billable weight in grams
 */
function calculateDimensionalWeightInGrams(length: number, width: number, height: number): number {
    const dimensionalFactor = 5000;
    // Convert dimensional weight to grams (multiply by 1000)
    return ((length * width * height) / dimensionalFactor) * 1000;
}

function calculateBillableWeightInGrams(weightInGrams: number, length: number, width: number, height: number): number {
    const dimensionalWeightGrams = calculateDimensionalWeightInGrams(length, width, height);
    return Math.max(weightInGrams, dimensionalWeightGrams);
}

/**
 * Compare two addresses to check if they match
 */
function areAddressesMatching(address1: any, address2: any): boolean {
    // Compare relevant fields for matching
    return (
        address1.street1 === address2.street1 &&
        address1.city === address2.city &&
        address1.state === address2.state &&
        address1.zip === address2.zip &&
        address1.country === address2.country
    );
}

/**
 * Generate a shipping label for an order using direct address data
 * Optimized for performance with timeouts
 */
async function generateLabelWithAddressData(
    orderId: string,
    fromAddressData: any,
    toAddressData: any,
    carrier: string,
    weight: number,
    dimensions: { length: number, width: number, height: number },
    rate: any,
    trackingNumber: any,
    partyName: string,
    consigneeName: string
): Promise<string | null> {
    try {
        // Skip label generation if critical data is missing
        if (!trackingNumber || !orderId) {
            return null;
        }

        // Basic validation to avoid unnecessary processing
        const hasFromAddress = fromAddressData && (fromAddressData.street1 || fromAddressData.city);
        const hasToAddress = toAddressData && (toAddressData.street1 || toAddressData.city);

        if (!hasFromAddress && !hasToAddress) {
            // Skip label generation if both addresses are missing critical data
            return null;
        }

        // Construct the label data directly from the address data
        const labelData = {
            orderId,
            shipper: {
                name: partyName || 'Shipper',
                company: fromAddressData?.company || '',
                street1: fromAddressData?.street1 || '',
                street2: fromAddressData?.street2 || '',
                city: fromAddressData?.city || '',
                state: fromAddressData?.state || '',
                zip: fromAddressData?.zip || '',
                country: fromAddressData?.country || '',
            },
            consignee: {
                name: consigneeName || 'Consignee',
                street1: toAddressData?.street1 || '',
                street2: toAddressData?.street2 || '',
                city: toAddressData?.city || '',
                state: toAddressData?.state || '',
                zip: toAddressData?.zip || '',
                country: toAddressData?.country || '',
                phone: toAddressData?.phone || '',
            },
            shipment: {
                trackingNumber: trackingNumber || '',
                weight: `${weight} G` || '0 G',
                dimensions: `${dimensions.length} x ${dimensions.width} x ${dimensions.height} cm` || '0 x 0 x 0 cm',
                serviceName: carrier || '',
                price: parseFloat(rate) || 0,
                date: new Date().toISOString().split('T')[0],
                declaredValue: 0,
            }
        };

        // Generate the label with a timeout - increased to 5 seconds
        const labelBufferPromise = generateShipmentLabel(labelData);
        const labelBuffer = await Promise.race([
            labelBufferPromise,
            new Promise<null>((_, reject) => setTimeout(() =>
                reject(new Error(`Label generation timed out for order ${orderId}`)), 5000))
        ]);

        if (!labelBuffer) {
            // console.log(`Label generation returned null for order ${orderId}`);
            return null;
        }

        // Generate unique key for S3
        const key = `shipment-labels/${Date.now()}-${orderId}.png`;

        // Upload to S3 with a timeout - increased to 6 seconds
        const uploadPromise = uploadToS3(labelBuffer, key);
        const labelUrl = await Promise.race([
            uploadPromise,
            new Promise<null>((_, reject) => setTimeout(() =>
                reject(new Error(`S3 upload timed out for order ${orderId}`)), 6000))
        ]);

        if (!labelUrl) {
            // console.log(`S3 upload returned null for order ${orderId}`);
            return null;
        }

        return labelUrl;
    } catch (error) {
        // console.error(`Error generating label for order ${orderId}:`, error);
        return null;
    }
}

/**
 * Check if address data is empty or contains only empty fields
 * @param addressData 
 * @returns boolean
 */
function isAddressDataEmpty(addressData: any): boolean {
    if (!addressData) return true;

    // More lenient check - any non-empty address field makes the address valid
    const addressFields = ['street1', 'street2', 'city', 'state', 'zip', 'country', 'company', 'name', 'phone'];

    // If any field has meaningful content, consider the address not empty
    const hasAddressData = addressFields.some(field =>
        addressData[field] && typeof addressData[field] === 'string' && addressData[field].trim() !== ''
    );

    if (!hasAddressData) {
        // console.log('Address data is empty or missing required fields:', addressData);
    }

    return !hasAddressData;
}

/**
 * Check if toAddress contains only name but no address fields
 * @param toAddress 
 * @returns boolean
 */
function hasOnlyName(toAddress: any): boolean {
    if (!toAddress) return false;

    // Check if name exists but address fields are missing
    const hasName = toAddress.name && toAddress.name.trim() !== '';
    const addressFields = ['street1', 'city', 'state', 'zip', 'country'];
    const hasAddressField = addressFields.some(field =>
        toAddress[field] && toAddress[field].trim() !== ''
    );

    return hasName && !hasAddressField;
}

// Function to get first and last day of month
function getMonthBoundaries(date: Date) {
    // Get the first day of the month at 00:00:00 UTC
    const firstDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0));

    // Get the last day of the month at 23:59:59 UTC
    const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 23, 59, 59));

    return { firstDay, lastDay };
}

// Function to group orders by month
function groupOrdersByMonth(orders: any[]) {
    const ordersByMonth = new Map<string, any[]>();

    orders.forEach(order => {
        const orderDate = new Date(order.orderDate);
        const monthKey = `${orderDate.getFullYear()}-${orderDate.getMonth()}`;

        if (!ordersByMonth.has(monthKey)) {
            ordersByMonth.set(monthKey, []);
        }

        ordersByMonth.get(monthKey)!.push(order);
    });

    return ordersByMonth;
}

// Function to group orders by carrier/service type
function groupOrdersByCarrier(orders: any[]) {
    const ordersByCarrier = new Map<string, any[]>();

    orders.forEach(order => {
        const carrier = order.carrier || '';

        if (!ordersByCarrier.has(carrier)) {
            ordersByCarrier.set(carrier, []);
        }

        ordersByCarrier.get(carrier)!.push(order);
    });

    return ordersByCarrier;
}

// Function to generate bill ID
function generateBillId(): string {
    // Generate a 5-digit random number
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_BILL_${randomDigits}`;
}

/**
 * Generate billing for imported orders
 * @param orders List of created orders
 * @param session Mongoose session
 */
async function generateBillingForOrders(
    orders: Array<{ orderId: string, userId: mongoose.Types.ObjectId, orderDate: Date, price: number, carrier: string }>,
    session: mongoose.ClientSession | null
): Promise<{ billsGenerated: number, errors: string[] }> {
    const result = {
        billsGenerated: 0,
        errors: [] as string[]
    };

    try {
        // Group orders by user
        const ordersByUser = new Map<string, any[]>();
        orders.forEach(order => {
            const userIdStr = order.userId.toString();
            if (!ordersByUser.has(userIdStr)) {
                ordersByUser.set(userIdStr, []);
            }
            ordersByUser.get(userIdStr)!.push(order);
        });

        // Process each user's orders
        for (const [userIdStr, userOrders] of ordersByUser.entries()) {
            try {
                const userId = new mongoose.Types.ObjectId(userIdStr);
                const ordersByMonth = groupOrdersByMonth(userOrders);

                for (const [monthKey, monthOrders] of ordersByMonth.entries()) {
                    const [year, month] = monthKey.split('-').map(Number);
                    const referenceDate = new Date(Date.UTC(year, month, 1));
                    const { firstDay, lastDay } = getMonthBoundaries(referenceDate);

                    // Group orders by carrier
                    const ordersByCarrier = groupOrdersByCarrier(monthOrders);

                    // Calculate totals
                    let totalAmount = 0;
                    let totalFreightCharge = 0;
                    const orderIds: string[] = [];

                    // Prepare services array for billing
                    const services: Array<{
                        serviceName: string;
                        carrier: string;
                        totalAmount: number;
                        count: number;
                    }> = [];

                    // Process each carrier group
                    for (const [carrier, carrierOrders] of ordersByCarrier.entries()) {
                        let carrierTotalAmount = 0;

                        // Calculate carrier total
                        carrierOrders.forEach(order => {
                            carrierTotalAmount += order.price || 0;
                            // Also update total amounts
                            totalAmount += order.price || 0;
                            totalFreightCharge += (order.discrepancyCharge || 0) + (order.signatureCharge || 0);
                            orderIds.push(order.orderId);
                        });

                        // Add to services array
                        services.push({
                            serviceName: carrier,
                            carrier: carrier,
                            totalAmount: carrierTotalAmount,
                            count: carrierOrders.length
                        });
                    }

                    const totalPayable = totalAmount + totalFreightCharge;

                    // Create bill with PAID status using unique ID
                    const billId = `HS_BILL_${Date.now().toString().slice(-3)}${Math.floor(1000 + Math.random() * 9000)}`;
                    // const billId = generateBillId();
                    const billData = {
                        _id: billId,
                        userId,
                        billingPeriod: {
                            from: firstDay,
                            to: lastDay,
                        },
                        billingDate: new Date(Date.UTC(year, month, 15)),
                        dueDate: new Date(Date.UTC(year, month + 1, 15)),
                        orders: orderIds,
                        services: services,
                        totalAmount,
                        totalFreightCharge,
                        payableAmount: totalPayable,
                        status: 'UNPAID',
                        amountReceived: 0,
                        paidAmount: 0,
                        pendingAmount: totalPayable,
                    };

                    // Set up create options with session if it exists
                    const createOptions = session ? { session } : {};
                    await BillingModel.create([billData], createOptions);

                    result.billsGenerated++;
                    // console.log(`Created bill: ${billId} for user: ${userIdStr} with ${orderIds.length} orders`);
                }
            } catch (error) {
                // console.error(`Error generating billing for user ${userIdStr}:`, error);
                result.errors.push(`Error generating billing for user ${userIdStr}: ${error instanceof Error ? error.message : String(error)}`);
            }
        }
    } catch (error) {
        // console.error('Error in generateBillingForOrders:', error);
        result.errors.push(`Error in billing generation: ${error instanceof Error ? error.message : String(error)}`);
    }

    return result;
}

/**
 * Parse date from various formats including DD/MM/YYYY
 * @param dateInput Date string or Date object
 * @returns Valid Date object or null if parsing fails
 */
function parseDate(dateInput: string | Date): Date {
    // If already a Date object, return it
    if (dateInput instanceof Date) {
        return dateInput;
    }

    try {
        // Check for DD/MM/YYYY format
        if (typeof dateInput === 'string') {
            const dateParts = dateInput.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
            if (dateParts) {
                // Extract day, month (0-based), and year
                const day = parseInt(dateParts[1], 10);
                const month = parseInt(dateParts[2], 10) - 1; // Month is 0-indexed in JS Date
                const year = parseInt(dateParts[3], 10);

                // Create date at midnight UTC to prevent timezone issues
                return new Date(Date.UTC(year, month, day));
            }
        }

        // Try standard date parsing
        const parsed = new Date(dateInput);
        if (!isNaN(parsed.getTime())) {
            return parsed;
        }

        // If all else fails, return current date
        // console.warn(`Could not parse date '${dateInput}', using current date instead`);
        return new Date();
    } catch (error) {
        console.error(`Error parsing date: ${error}`);
        return new Date();
    }
}

export const importManualOrders = async (req: Request & { startTime?: number }, res: Response) => {
    // Add start time for tracking execution time
    req.startTime = Date.now();

    // Validate request
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
        return res.status(400).json({
            success: false,
            message: 'Validation failed',
            errors: errors.array(),
            data: []
        });
    }

    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: 'Unauthorized',
            data: []
        });
    }

    const orderCreatorId = (req.user as JwtPayload).userId;
    const orders = req.body;

    if (!Array.isArray(orders)) {
        return res.status(400).json({
            success: false,
            message: 'Request body must be an array of orders',
            data: []
        });
    }

    // Log the request size to help with debugging
    const requestSize = JSON.stringify(req.body).length / (1024 * 1024);
    // console.log(`Import request size: ${requestSize.toFixed(2)} MB, Order count: ${orders.length}`);

    // Check if request exceeds recommended size and provide guidance
    if (requestSize > 90) {
        // console.warn(`WARNING: Large import request (${requestSize.toFixed(2)} MB). Consider splitting into smaller batches.`);
    }

    // Log the size of the request for debugging
    // console.log(`Processing import request with ${orders.length} orders`);

    // Results tracking
    const responseData: any[] = [];
    const labelGenerationErrors: string[] = [];
    const createdOrders: Array<{ orderId: string, userId: mongoose.Types.ObjectId, orderDate: Date, price: number, carrier: string }> = [];
    const failedOrders: Array<{ index: number, order: any, error: string }> = [];
    let billingResult = { billsGenerated: 0, errors: [] as string[] };

    // Optimized concurrency and chunking settings for maximum performance
    const maxConcurrentChunks = 8; // Increased parallel processing
    const ordersPerChunk = 25;     // Larger chunks for fewer transactions
    const totalChunks = Math.ceil(orders.length / ordersPerChunk);

    // Log performance settings
    // console.log(`Processing with ${maxConcurrentChunks} concurrent chunks, ${ordersPerChunk} orders per chunk`);
    // console.time('importOrdersTotal');

    // Process orders in batches to avoid memory issues with very large arrays
    for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += maxConcurrentChunks) {
        const currentBatchChunks = Math.min(maxConcurrentChunks, totalChunks - chunkIndex);
        const batchPromises = [];

        for (let i = 0; i < currentBatchChunks; i++) {
            const currentChunkIndex = chunkIndex + i;
            const startIdx = currentChunkIndex * ordersPerChunk;
            const endIdx = Math.min(startIdx + ordersPerChunk, orders.length);
            const chunk = orders.slice(startIdx, endIdx);

            // Process this chunk
            const chunkPromise = (async () => {
                const chunkResults: any[] = [];

                for (let j = 0; j < chunk.length; j++) {
                    const orderIndex = startIdx + j;
                    const order = chunk[j];

                    try {
                        // Extract order data
                        const {
                            toAddress,
                            fromAddress,
                            parcel,
                            carrier,
                            service,
                            rate,
                            trackingNumber,
                            metadata,
                            orderDate,
                            shippingDate,
                            partyName,
                            status,
                        } = order;

                        // Basic validation
                        if (!metadata || !metadata.userId) {
                            throw new Error(`Order #${orderIndex + 1} is missing required metadata (userId)`);
                        }

                        // Check if user exists (can add code to check user existence if needed)
                        const userId = metadata.userId;

                        // Use withRetry for the entire order creation process
                        await withRetry(async () => {
                            // Create a new session for each retry attempt
                            const session = await mongoose.startSession();

                            try {
                                session.startTransaction();

                                // 1. Handle FROM address
                                let fromAddressId = null;
                                let fromAddressData = null;

                                // Check if user has a primary pickup address
                                const userPrimaryAddress = await getPrimaryPickupAddress(userId, session);

                                if (userPrimaryAddress.id) {
                                    // If the user has a primary address, check if it matches the provided fromAddress
                                    const existingAddressData = userPrimaryAddress.data as any;

                                    if (fromAddress && !isAddressDataEmpty(fromAddress) && !areAddressesMatching(existingAddressData, fromAddress)) {
                                        // Create new address in EasyPost if it doesn't match
                                        const easyPostFromAddress = await createEasyPostAddress(fromAddress);

                                        // Save new address
                                        const [newFromAddress] = await Address.create([{
                                            userId,
                                            addressType: 'PICKUP',
                                            isPrimary: false, // Not primary since user already has primary
                                            serviceName: 'EASYPOST',
                                            serviceId: easyPostFromAddress.id,
                                            serviceData: easyPostFromAddress,
                                        }], { session });

                                        fromAddressId = newFromAddress.serviceId;
                                        fromAddressData = easyPostFromAddress;
                                    } else {
                                        // Use existing primary address
                                        fromAddressId = userPrimaryAddress.id;
                                        fromAddressData = userPrimaryAddress.data;
                                    }
                                } else if (fromAddress && !isAddressDataEmpty(fromAddress)) {
                                    // User has no primary address, create a new one only if fromAddress has valid data
                                    const easyPostFromAddress = await createEasyPostAddress(fromAddress);

                                    // Save new address as primary
                                    const [newFromAddress] = await Address.create([{
                                        userId,
                                        addressType: 'PICKUP',
                                        isPrimary: true, // Mark as primary since user has no primary
                                        serviceName: 'EASYPOST',
                                        serviceId: easyPostFromAddress.id,
                                        serviceData: easyPostFromAddress,
                                    }], { session });

                                    fromAddressId = newFromAddress.serviceId;
                                    fromAddressData = easyPostFromAddress;
                                }
                                // If no address is found or provided, fromAddressId and fromAddressData will remain null

                                // 2. Handle TO address
                                let toAddressId = null;
                                let consigneeName = null;

                                if (toAddress) {
                                    // Check if toAddress has only name but no address fields
                                    if (hasOnlyName(toAddress)) {
                                        consigneeName = toAddress.name;
                                    } else if (!isAddressDataEmpty(toAddress)) {
                                        // Create TO address in EasyPost only if valid address data is provided
                                        const easyPostToAddress = await createEasyPostAddress(toAddress);

                                        // Save TO address
                                        const [newToAddress] = await Address.create([{
                                            userId,
                                            addressType: 'DELIVERY',
                                            serviceName: 'EASYPOST',
                                            serviceId: easyPostToAddress.id,
                                            serviceData: easyPostToAddress,
                                        }], { session });

                                        toAddressId = newToAddress.serviceId;
                                        consigneeName = toAddress.name;
                                    }
                                }
                                // If no address is found or provided, toAddressId and consigneeName will remain null

                                // 3. Generate orderId
                                const orderId = await generateUniqueOrderId(session);


                                const billableWeightGrams = calculateBillableWeightInGrams(
                                    parcel?.weight || 0,
                                    parcel?.length || 0,
                                    parcel?.width || 0,
                                    parcel?.height || 0
                                );

                                // Parse dates with our improved parser
                                const parsedOrderDate = orderDate ? parseDate(orderDate) : new Date();
                                const parsedShippingDate = shippingDate ? parseDate(shippingDate) : new Date();

                                // Validate the parsed dates
                                if (isNaN(parsedOrderDate.getTime())) {
                                    throw new Error(`Order #${orderIndex + 1} has invalid orderDate format. Please use YYYY-MM-DD or DD/MM/YYYY format.`);
                                }

                                if (isNaN(parsedShippingDate.getTime())) {
                                    throw new Error(`Order #${orderIndex + 1} has invalid shippingDate format. Please use YYYY-MM-DD or DD/MM/YYYY format.`);
                                }

                                // 5. Create Order document
                                const orderData = {
                                    _id: orderId,
                                    userId: new mongoose.Types.ObjectId(userId),
                                    toAddress: toAddressId,
                                    fromAddress: fromAddressId,
                                    consignee: consigneeName,
                                    orderDate: parsedOrderDate,
                                    shippingDate: parsedShippingDate,
                                    packageDimension: {
                                        length: parcel?.length || 0,
                                        width: parcel?.width || 0,
                                        height: parcel?.height || 0,
                                        weight: parcel?.weight || 0,
                                    },
                                    shipments: {
                                        items: ["Ring"], // Default value
                                        category: "FASHION ACCESSORIES",
                                        quantity: 1,
                                        price: 0,
                                        SKU: "",
                                        HSNCode: "",
                                        weight: "",
                                    },
                                    shipmentStatus: status || 'READY_TO_PICKUP',
                                    pickupStatus: 'PICKUP_SCHEDULE',
                                    price: parseFloat(rate) || 0,
                                    trackingNumber: trackingNumber || null,
                                    serviceName: carrier || '',
                                    billableWeight: billableWeightGrams,
                                    note: order.note || "",
                                    invoiced: true
                                };

                                // Create Order document
                                const [savedOrder] = await Order.create([orderData], { session });

                                // 6. Create AdminOrder document
                                const adminOrderData: any = {
                                    _id: orderId,
                                    userId: new mongoose.Types.ObjectId(userId),
                                    orderCreatorId: new mongoose.Types.ObjectId(orderCreatorId),
                                    orderId: orderId,
                                    toAddress: toAddressId,
                                    fromAddress: fromAddressId,
                                    orderDate: parsedOrderDate,
                                    shippingDate: parsedShippingDate,
                                    orderType: 'MANUAL',
                                    shipmentStatus: status || 'ORDER_GENERATED',
                                    isDeleted: false,
                                    invoiced: true,
                                    metadata: metadata || {},
                                    serviceName: carrier || '',
                                    price: parseFloat(rate) || 0,
                                };

                                // Add shipment data if tracking number exists
                                if (trackingNumber) {
                                    adminOrderData.orderData = {
                                        shipments: [{
                                            trackingCode: trackingNumber,
                                            selectedRate: {
                                                rate: rate || 0,
                                                service: service || "",
                                                carrier: carrier || "",
                                            }
                                        }],
                                        events: [],
                                        rates: []
                                    };
                                }

                                // Create admin order
                                const [savedAdminOrder] = await AdminOrder.create([adminOrderData], { session });

                                // Track created order for billing generation
                                createdOrders.push({
                                    orderId,
                                    userId: new mongoose.Types.ObjectId(userId),
                                    orderDate: parsedOrderDate,
                                    price: parseFloat(rate) || 0,
                                    carrier: carrier || ''
                                });

                                // 7. Prepare for label generation but don't block order creation
                                let labelUrl = null;

                                // Only generate labels if we have sufficient address information
                                // This makes the import much faster by deferring label generation
                                const hasRequiredLabelInfo =
                                    (fromAddressData || (fromAddress && !isAddressDataEmpty(fromAddress))) &&
                                    ((toAddressId && consigneeName) || (toAddress && !isAddressDataEmpty(toAddress)));

                                if (!hasRequiredLabelInfo) {
                                    // console.log(`Skipping label generation for order ${orderId} - insufficient address data.`);
                                    // console.log(`From address data: ${!!fromAddressData}, From address valid: ${!isAddressDataEmpty(fromAddress || {})}`);
                                    // console.log(`To address ID: ${!!toAddressId}, Consignee name: ${!!consigneeName}, To address valid: ${!isAddressDataEmpty(toAddress || {})}`);
                                } else if (!trackingNumber) {
                                    // console.log(`Skipping label generation for order ${orderId} - no tracking number.`);
                                }

                                if (hasRequiredLabelInfo && trackingNumber) {
                                    try {
                                        // console.log(`Generating label for order ${orderId} with tracking ${trackingNumber}`);

                                        // Get toAddress data if it exists - with a short timeout
                                        const toAddressData = toAddressId ? await Promise.race([
                                            Address.findOne({
                                                userId: new mongoose.Types.ObjectId(userId),
                                                serviceId: toAddressId,
                                                isDeleted: false
                                            }).session(session),
                                            new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500))
                                        ]) : null;
                                        const toAddressServiceData = toAddressData ? toAddressData.serviceData : null;

                                        // Create default address data if needed
                                        const defaultFromAddress = {
                                            name: partyName,
                                            company: '',
                                            street1: '',
                                            street2: '',
                                            city: '',
                                            state: '',
                                            zip: '',
                                            country: '',
                                        };

                                        const defaultToAddress = {
                                            name: consigneeName,
                                            street1: '',
                                            street2: '',
                                            city: '',
                                            state: '',
                                            zip: '',
                                            country: '',
                                            phone: '',
                                        };

                                        // Use available address data or defaults
                                        const finalFromAddress = fromAddressData || defaultFromAddress;
                                        const finalToAddress = toAddressServiceData || defaultToAddress;

                                        // Generate label with timeout protection
                                        const labelPromise = generateLabelWithAddressData(
                                            orderId,
                                            finalFromAddress,
                                            finalToAddress,
                                            carrier || '',
                                            parcel?.weight || 0,
                                            {
                                                length: parcel?.length || 0,
                                                width: parcel?.width || 0,
                                                height: parcel?.height || 0
                                            },
                                            rate || 0,
                                            trackingNumber || '',
                                            partyName,
                                            consigneeName
                                        );

                                        // Set a timeout for label generation to prevent hanging
                                        try {
                                            // Increased timeout to 10 seconds (10000ms)
                                            labelUrl = await Promise.race([
                                                labelPromise,
                                                new Promise<null>((_, reject) => setTimeout(() =>
                                                    reject(new Error(`Overall label generation timed out for order ${orderId}`)), 10000))
                                            ]);
                                        } catch (labelError: any) {
                                            // console.error(`Label generation error for order ${orderId}:`, labelError);
                                            labelGenerationErrors.push(`Failed to generate label for order ${orderId}: ${labelError.message}`);
                                            // Continue with order creation without label
                                            labelUrl = null;
                                        }

                                        if (labelUrl) {
                                            // Update the order with the label URL
                                            await Order.findByIdAndUpdate(
                                                orderId,
                                                { labelUrl },
                                                { session }
                                            );
                                        } else {
                                            // Don't block order creation for label failures
                                            labelGenerationErrors.push(`Label generation timed out for order #${orderIndex + 1} (${orderId})`);
                                        }
                                    } catch (error: any) {
                                        // console.log(`Label generation error for order #${orderIndex + 1}: ${error.message}`);
                                        labelGenerationErrors.push(`Failed to generate label for order #${orderIndex + 1} (${orderId})`);
                                        // Continue with order creation
                                    }
                                }

                                // Format response
                                chunkResults.push({
                                    id: savedAdminOrder._id,
                                    userId: savedAdminOrder.userId,
                                    orderId: savedAdminOrder.orderId,
                                    trackingNumber: trackingNumber || null,
                                    shipmentStatus: savedAdminOrder.shipmentStatus,
                                    serviceName: savedAdminOrder.serviceName,
                                    labelUrl: labelUrl
                                });

                                // Commit the transaction
                                await session.commitTransaction();
                                // console.log(`Successfully imported order #${orderIndex + 1} with ID: ${orderId}`);

                                return true; // Indicate success
                            } catch (error: any) {
                                // If there's an error, abort the transaction
                                if (session.inTransaction()) {
                                    await session.abortTransaction();
                                }
                                throw error;
                            } finally {
                                // Always end the session
                                safelyEndSession(session);
                            }
                        });
                    } catch (error: any) {
                        console.error(`Error processing order at index ${orderIndex}:`, error);
                        failedOrders.push({
                            index: orderIndex,
                            order: order,
                            error: error.message || 'Unknown error'
                        });
                    }
                }

                return chunkResults;
            })();

            batchPromises.push(chunkPromise);
        }

        // Wait for current batch of chunks to complete
        const batchResults = await Promise.all(batchPromises);

        // Flatten and add chunk results to the responseData
        for (const chunkResult of batchResults) {
            responseData.push(...chunkResult);
        }

        // Log progress
        // console.log(`Processed ${Math.min((chunkIndex + maxConcurrentChunks) * ordersPerChunk, orders.length)} of ${orders.length} orders`);
    }

    // End timing for order processing
    // console.timeEnd('importOrdersTotal');
    // console.log(`Processed ${responseData.length} orders successfully out of ${orders.length}`);

    // Generate billing for all created orders in a separate transaction
    if (createdOrders.length > 0) {
        try {
            // console.log(`Starting billing generation for ${createdOrders.length} orders`);
            // console.time('billingGeneration');

            // Set a maximum time for billing generation to prevent extremely long wait times
            const billingPromise = withRetry(async () => {
                const session = await mongoose.startSession();
                try {
                    session.startTransaction();
                    billingResult = await generateBillingForOrders(createdOrders, session);
                    await session.commitTransaction();
                    return billingResult;
                } catch (error: any) {
                    if (session.inTransaction()) {
                        await session.abortTransaction();
                    }
                    throw error;
                } finally {
                    safelyEndSession(session);
                }
            });

            // Set a timeout for billing generation (30 seconds)
            const timeoutPromise = new Promise<{ billsGenerated: number, errors: string[] }>((resolve) =>
                setTimeout(() => resolve({
                    billsGenerated: 0,
                    errors: ['Billing generation timed out - will be processed in background']
                }), 30000)
            );

            // Race between billing generation and timeout
            billingResult = await Promise.race([billingPromise, timeoutPromise]);
            // console.timeEnd('billingGeneration');
        } catch (billingError: any) {
            console.error('Error generating billing:', billingError);
            // console.timeEnd('billingGeneration');
            billingResult.errors.push(`Error in billing generation: ${billingError.message}`);
        }
    }

    // Prepare response message
    const executionTimeMs = Date.now() - req.startTime;
    const executionTimeSec = (executionTimeMs / 1000).toFixed(2);
    let message = `${responseData.length} orders imported successfully in ${executionTimeSec} seconds`;

    if (failedOrders.length > 0) {
        message += `, ${failedOrders.length} orders failed`;
    }
    if (labelGenerationErrors.length > 0) {
        message += ', some labels will be generated asynchronously';
    }
    if (billingResult.billsGenerated > 0) {
        message += `. ${billingResult.billsGenerated} billing records generated.`;
    }

    return res.status(failedOrders.length > 0 && responseData.length === 0 ? 500 : 201).json({
        success: responseData.length > 0,
        message: message,
        data: responseData,
        failedOrders: failedOrders.length > 0 ? failedOrders : undefined,
        labelErrors: labelGenerationErrors.length > 0 ? labelGenerationErrors : undefined,
        billing: {
            billsGenerated: billingResult.billsGenerated,
            errors: billingResult.errors.length > 0 ? billingResult.errors : undefined
        }
    });
};
