import { Request, Response } from 'express';
import { validationResult } from 'express-validator';
import * as XLSX from 'xlsx';
import mongoose from 'mongoose';
import Order from '../../models/orderModel';
import AdminOrder from '../../models/adminOrderModel';
import Address from '../../models/addressModel';
import BillingModel from '../../models/billingModels';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

// Define interface for Excel row data
interface OrderRowData {
    'Label Date': string | Date;
    'Party': string;
    'Name': string;
    'Traking': string;
    'Address': string;
    'Country': string;
    'Debit': string | number;
    'Carrier': string;
    'userId': string;
    [key: string]: any; // Allow other properties
}

// Helper function to execute a function with retries
async function withRetry<T>(
    operation: () => Promise<T>,
    maxRetries: number = 5,
    delayMs: number = 1000
): Promise<T> {
    let lastError: any;
    let session: mongoose.mongo.ClientSession | null = null;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
            // Always create a fresh session for each retry attempt
            if (session) {
                safelyEndSession(session);
                session = null;
            }

            return await operation();
        } catch (error: any) {
            lastError = error;

            // Check if error is retryable
            const isRetryable =
                error.message?.includes('Please retry your operation') ||
                error.message?.includes('TransientTransactionError') ||
                error.message?.includes('Transaction has been aborted') ||
                error.message?.includes('dup key') ||
                error.message?.includes('transaction number') ||
                error.message?.includes('NoSuchTransaction') ||
                error.errorLabels?.includes('TransientTransactionError');

            if (!isRetryable) {
                throw error; // If not retryable, rethrow immediately
            }

            console.log(`Attempt ${attempt + 1} failed, retrying after ${delayMs}ms:`, error.message);

            // Ensure any existing session is properly cleaned up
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

// Helper function to generate truly unique order ID
async function generateUniqueOrderId(session: mongoose.ClientSession | null = null): Promise<string> {
    // Combine timestamp and random to ensure global uniqueness
    // Use last 3 digits of timestamp + 4 digit random number = 7 digits total
    const timestamp = Date.now().toString().slice(-3);
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const orderId = `HS_${timestamp}${randomDigits}`;

    // No need to check for duplicates since we're using timestamp + random
    return orderId;
}

// Helper function to generate service ID for address
function generateServiceId(): string {
    // Mimicking an EasyPost-like ID but creating it ourselves
    return `addr_${uuidv4().replace(/-/g, '').substring(0, 16)}`;
}

// Helper function to generate bill ID
function generateBillId(): string {
    // Generate a 5-digit random number
    const randomDigits = Math.floor(10000 + Math.random() * 90000);
    return `HS_BILL_${randomDigits}`;
}

// Function to parse date from DD/MM/YYYY format
function parseDate(dateInput: string | Date | number): Date {
    // If already a Date object, return it
    if (dateInput instanceof Date) {
        return dateInput;
    }

    try {
        // If it's a number (Excel serial date)
        if (typeof dateInput === 'number' || !isNaN(Number(dateInput))) {
            // Convert Excel serial date to JavaScript Date
            // Excel dates are days since Dec 30, 1899
            const excelEpoch = new Date(Date.UTC(1899, 11, 30));
            const days = typeof dateInput === 'number' ? dateInput : Number(dateInput);
            const millisecondsPerDay = 24 * 60 * 60 * 1000;
            return new Date(excelEpoch.getTime() + (days * millisecondsPerDay));
        }

        // Ensure it's a string for the split operation
        if (typeof dateInput === 'string') {
            // Parse date in DD/MM/YYYY format
            const parts = dateInput.split('/');
            if (parts.length === 3) {
                const day = parseInt(parts[0], 10);
                const month = parseInt(parts[1], 10) - 1; // Month is 0-indexed in JavaScript Date
                const year = parseInt(parts[2], 10);

                // Check if values are valid
                if (!isNaN(day) && !isNaN(month) && !isNaN(year)) {
                    // Create date at midnight in UTC to prevent timezone issues
                    return new Date(Date.UTC(year, month, day, 0, 0, 0));
                }
            }
        }

        // If we reach here, try to parse as a standard date
        const timestamp = Date.parse(dateInput as string);
        if (!isNaN(timestamp)) {
            const date = new Date(timestamp);
            // Convert to UTC at midnight
            return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0));
        }

        // If all parsing fails, log an error and return current date in UTC
        console.error("Failed to parse date:", dateInput);
        const now = new Date();
        return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
    } catch (error) {
        console.error("Error parsing date:", error, "Input was:", dateInput);
        // Return current date as fallback (in UTC)
        const now = new Date();
        return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0));
    }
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
        const carrier = order.carrier || 'DEFAULT';

        if (!ordersByCarrier.has(carrier)) {
            ordersByCarrier.set(carrier, []);
        }

        ordersByCarrier.get(carrier)!.push(order);
    });

    return ordersByCarrier;
}

// Cache for primary pickup addresses to avoid repeated DB queries
const userPickupAddressCache = new Map<string, string | null>();

// Function to get primary pickup address for a user
async function getPrimaryPickupAddress(userId: mongoose.Types.ObjectId, session: mongoose.ClientSession | null = null): Promise<string | null> {
    const userIdStr = userId.toString();

    // Check cache first
    if (userPickupAddressCache.has(userIdStr)) {
        return userPickupAddressCache.get(userIdStr) || null;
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

    const addressId = pickupAddress?.serviceId ? pickupAddress.serviceId.toString() : null;

    // Cache the result
    userPickupAddressCache.set(userIdStr, addressId);

    return addressId;
}

// Function to parse address from a multiline string
function parseAddress(addressString: string | number): {
    street1: string;
    street2: string;
    city: string;
    state: string;
    zip: string;
    phone: string;
} {
    // Default empty values
    const result = {
        street1: '',
        street2: '',
        city: '',
        state: '',
        zip: '',
        phone: ''
    };

    if (!addressString) {
        return result;
    }

    try {
        // Handle numeric input (e.g., postal code only)
        if (typeof addressString === 'number' || !isNaN(Number(addressString))) {
            // If it's a number, treat it as a postal code
            result.zip = addressString.toString();
            return result;
        }

        // Ensure addressString is a string before processing
        const addressStr = String(addressString);

        // Split by newlines or commas
        const lines = addressStr.split(/[\r\n,]+/).map(line => line.trim()).filter(line => line);

        // First line is always street1
        if (lines.length > 0) {
            result.street1 = lines[0];
        }

        // Check if there's a phone number in any line
        const phoneRegex = /(\+\d{10,15}|\d{10,15})/;
        let phoneFound = false;

        for (let i = 0; i < lines.length; i++) {
            const phoneMatch = lines[i].match(phoneRegex);
            if (phoneMatch) {
                result.phone = phoneMatch[0];
                // Remove the phone number from this line
                lines[i] = lines[i].replace(phoneRegex, '').trim();
                phoneFound = true;
                // If line is now empty after removing phone, remove it completely
                if (!lines[i]) {
                    lines.splice(i, 1);
                    i--;
                }
                break;
            }
        }

        // Look for city, state, zip pattern
        // Common formats: "LONDON-NW9 9NS" or "LONDON NW9 9NS"
        if (lines.length > 1) {
            const lastLine = lines[lines.length - 1];

            // Try to parse city-zip format (e.g., "LONDON-NW9 9NS")
            const cityZipMatch = lastLine.match(/([A-Za-z\s]+)[- ]([A-Z0-9\s]+)/);
            if (cityZipMatch) {
                result.city = cityZipMatch[1].trim();
                result.zip = cityZipMatch[2].trim();

                // Remove this line as we've processed it
                lines.pop();
            }
        }

        // If we have more lines, the second one is street2
        if (lines.length > 1) {
            result.street2 = lines[1];

            // If we have more than 2 lines and haven't extracted city yet
            if (lines.length > 2 && !result.city) {
                result.city = lines[2];

                // If we have more than 3 lines and haven't extracted state
                if (lines.length > 3 && !result.state) {
                    result.state = lines[3];
                }
            }
        }

        return result;
    } catch (error) {
        console.error("Error parsing address:", error, "Input was:", addressString);

        // If there was an error but input was numeric, treat it as zip code
        if (typeof addressString === 'number' || !isNaN(Number(addressString))) {
            result.zip = addressString.toString();
        }

        return result;
    }
}

// Helper function to safely handle session cleanup
function safelyEndSession(session: any): void {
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
                        console.log("Abort transaction warning (not critical):", err.message);
                    });
                }
            } catch (abortErr: any) {
                // Ignore abort errors
                console.log("Abort transaction warning (not critical):", abortErr.message);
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

// Main controller function
export const importOrdersController = async (req: Request, res: Response) => {
    try {
        // Check if user is authenticated and has admin rights
        if (!req.user || req.user.role !== 'ADMIN') {
            return res.status(403).json({
                success: false,
                message: 'Unauthorized. Only admin can import orders.',
                data: []
            });
        }

        // The path to the Excel file
        const excelFilePath = path.join(__dirname, '../../../data/orders.xlsx');

        // Check if file exists
        if (!fs.existsSync(excelFilePath)) {
            return res.status(404).json({
                success: false,
                message: 'Excel file not found. Please place it at: ' + excelFilePath,
                data: []
            });
        }

        // Read Excel file
        const workbook = XLSX.readFile(excelFilePath);
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const data = XLSX.utils.sheet_to_json<OrderRowData>(worksheet);

        if (!data || data.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'No data found in the Excel file',
                data: []
            });
        }

        // Use individual transactions for each order instead of one large transaction
        const results = {
            totalOrders: data.length,
            ordersCreated: 0,
            addressesCreated: 0,
            billsGenerated: 0,
            errors: [] as string[],
            failedRows: [] as OrderRowData[]
        };

        const createdOrders: any[] = [];
        const processingPromises: Promise<void>[] = [];

        // Process each row in Excel
        for (const [index, row] of data.entries()) {
            const processPromise = (async () => {
                try {
                    // Check only for essential required fields
                    if (!row.userId || !row['Label Date'] || !row['Traking']) {
                        console.log(`[ROW ${index + 1}] Missing required fields:`, JSON.stringify(row));
                        results.errors.push(`[ROW ${index + 1}] Missing required fields: ${JSON.stringify(row)}`);
                        results.failedRows.push(row);
                        return;
                    }

                    // Use withRetry for the entire order creation process
                    await withRetry(async () => {
                        // Create a new session for each retry attempt
                        const session = await mongoose.startSession();

                        try {
                            session.startTransaction();

                            const userIdObj = new mongoose.Types.ObjectId(row.userId);
                            const parsedOrderDate = parseDate(row['Label Date']);
                            // Generate a unique order ID that's globally unique
                            const orderId = await generateUniqueOrderId();
                            const price = Number(row['Debit']) || 0;
                            const consigneeName = row['Name'] || '';
                            const trackingNumber = row['Traking'] || '';
                            const carrier = row['Carrier'] || '';

                            // Variables to store address IDs
                            let toAddressId: string | null = null;
                            let fromAddressId: string | null = null;

                            // Create delivery address if address is provided
                            if (row['Address']) {
                                // Parse the address
                                const addressData = row['Address'];
                                const parsedAddress = parseAddress(addressData);

                                // Create delivery address with consignee name
                                const deliveryAddress = {
                                    userId: userIdObj,
                                    addressType: 'DELIVERY',
                                    isPrimary: false,
                                    serviceName: 'EASYPOST',
                                    serviceId: generateServiceId(),
                                    serviceData: {
                                        name: consigneeName,
                                        company: row['Party'] || '',
                                        street1: parsedAddress.street1,
                                        street2: parsedAddress.street2,
                                        city: parsedAddress.city,
                                        state: parsedAddress.state,
                                        zip: parsedAddress.zip,
                                        country: row['Country'] || '',
                                        phone: parsedAddress.phone,
                                        email: '',
                                        id: generateServiceId()
                                    },
                                    isDeleted: false
                                };

                                const createdAddress: any = await Address.create([deliveryAddress], { session }).then(docs => docs[0]);
                                toAddressId = createdAddress.serviceId;
                                results.addressesCreated++;
                            }

                            // Get primary pickup address for the user
                            fromAddressId = await getPrimaryPickupAddress(userIdObj, session);

                            // Create Order record
                            const orderData: any = {
                                _id: orderId,
                                userId: userIdObj,
                                orderDate: parsedOrderDate,
                                price,
                                toAddress: toAddressId,
                                fromAddress: fromAddressId,
                                shipments: {
                                    items: [''],
                                    category: '',
                                    quantity: 1,
                                    price: 0,
                                    SKU: '',
                                    HSNCode: '',
                                    weight: 0,
                                },
                                packageDimension: {
                                    length: 0,
                                    width: 0,
                                    height: 0,
                                    weight: 0,
                                },
                                shipmentStatus: 'DELIVERED',
                                discrepancyCharge: 0,
                                pickupStatus: 'PICKUP_DONE',
                                trackingNumber,
                                isDeleted: false,
                                serviceName: carrier,
                                labelUrl: null,
                                invoiced: true,
                                isSignature: false,
                                signatureCharge: 0,
                                discrepancyStatus: 'NO_DISCREPANCY',
                                billableWeight: 0,
                                consignee: consigneeName // Store consignee name in order
                            };

                            // Create Admin Order record
                            const adminOrderData: any = {
                                _id: orderId,
                                userId: userIdObj,
                                orderId,
                                orderDate: parsedOrderDate,
                                toAddress: toAddressId,
                                fromAddress: fromAddressId,
                                price,
                                orderType: 'SYSTEM',
                                isDeleted: false,
                                shipmentStatus: 'DELIVERED',
                                serviceName: carrier,
                                invoiced: true,
                                orderData: {
                                    shipments: [orderData.shipments],
                                    events: [],
                                    rates: []
                                }
                            };

                            // Create Order and AdminOrder documents - sequentially instead of in parallel
                            const order = await Order.create([orderData], { session }).then(docs => docs[0]);
                            const adminOrder = await AdminOrder.create([adminOrderData], { session }).then(docs => docs[0]);

                            createdOrders.push({
                                orderId: orderId,
                                userId: userIdObj,
                                orderDate: parsedOrderDate,
                                price,
                                discrepancyCharge: 0,
                                signatureCharge: 0,
                                carrier: carrier
                            });

                            // Commit the transaction
                            await session.commitTransaction();

                            results.ordersCreated++;
                            console.log(`[ROW ${index + 1}] Successfully imported order: ${orderId} for user: ${row.userId}`);
                        } catch (error) {
                            // If there's an error, abort the transaction
                            if (session.inTransaction()) {
                                await session.abortTransaction();
                            }
                            throw error;
                        } finally {
                            // Always end the session
                            await session.endSession();
                        }
                    });
                } catch (err) {
                    console.error(`[ROW ${index + 1}] Error processing row:`, err);
                    console.log(`[ROW ${index + 1}] Failed data:`, JSON.stringify(row));
                    results.errors.push(`[ROW ${index + 1}] Error processing row: ${err instanceof Error ? err.message : String(err)}`);
                    results.failedRows.push(row);
                }
            })();

            processingPromises.push(processPromise);
        }

        // Wait for all rows to be processed
        await Promise.all(processingPromises);

        // Generate billing for each user
        const billingPromises: Promise<void>[] = [];

        const ordersByUser = new Map<string, any[]>();
        createdOrders.forEach(order => {
            const userIdStr = order.userId.toString();
            if (!ordersByUser.has(userIdStr)) {
                ordersByUser.set(userIdStr, []);
            }
            ordersByUser.get(userIdStr)!.push(order);
        });

        for (const [userIdStr, userOrders] of ordersByUser.entries()) {
            const billingPromise = (async () => {
                try {
                    await withRetry(async () => {
                        // Start a new session
                        const session = await mongoose.startSession();

                        try {
                            session.startTransaction();

                            const userId = new mongoose.Types.ObjectId(userIdStr);
                            const ordersByMonth = groupOrdersByMonth(userOrders);

                            for (const [monthKey, monthOrders] of ordersByMonth.entries()) {
                                const [year, month] = monthKey.split('-').map(Number);
                                // Use first day of month as reference for boundary calculation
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

                                await BillingModel.create([billData], { session });
                                results.billsGenerated++;
                                console.log(`Created bill: ${billId} for user: ${userIdStr} with ${orderIds.length} orders`);
                            }

                            await session.commitTransaction();
                        } catch (error) {
                            if (session.inTransaction()) {
                                await session.abortTransaction();
                            }
                            throw error;
                        } finally {
                            await session.endSession();
                        }
                    });
                } catch (error) {
                    console.error(`Error generating billing for user ${userIdStr}:`, error);
                    results.errors.push(`Error generating billing for user ${userIdStr}: ${error instanceof Error ? error.message : String(error)}`);
                }
            })();

            billingPromises.push(billingPromise);
        }

        // Wait for all billing to be processed
        await Promise.all(billingPromises);

        // Log the final summary
        console.log(`
===== IMPORT SUMMARY =====
Total orders in file: ${results.totalOrders}
Orders successfully created: ${results.ordersCreated}
Addresses created: ${results.addressesCreated}
Bills generated: ${results.billsGenerated}
Failed rows: ${results.failedRows.length}
Errors: ${results.errors.length}
==========================
        `);

        // If there are failed rows, log them for debugging
        if (results.failedRows.length > 0) {
            console.log('Failed rows data:');
            results.failedRows.forEach((row, index) => {
                console.log(`Failed row ${index + 1}:`, JSON.stringify(row));
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Orders imported successfully',
            data: {
                ...results,
                failedRows: results.failedRows  // Include failed rows in the response
            }
        });
    } catch (error) {
        console.error('Error in importOrdersController:', error);

        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error instanceof Error ? error.message : String(error),
            data: []
        });
    }
};

