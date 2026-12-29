import mongoose from 'mongoose';
import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import { data as routes } from './routes/Routes';
import { adminRoutes as adminRoutes } from './routes/adminRoutes';
import { data as authRoutes } from './routes/authRoutes';
// import swaggerUi from 'swagger-ui-express';
// import swaggerSpecs from './swaggerConfig';
import { webhookRoutes } from './routes/webhookRoutes';
import { startMonthlyBillingJob, generatePendingBills } from './controller/billing/generateBillingController';
import axios from 'axios';


// CDN CSS
// const CSS_URL = "https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/4.1.0/swagger-ui.min.css";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const HOST_URL = process.env.HOST_URL || 'http://localhost';

const mongoURI = process.env.MONGODB_URI || '';

const connectToMongoDB = async () => {
    try {
        await mongoose.connect(mongoURI, {
            serverSelectionTimeoutMS: 100000,
        });
        console.log('Connected to MongoDB');
    } catch (err) {
        console.error('Error connecting to MongoDB:', err);
        throw err;  // Throw the error instead of exiting the process
    }
};

// Handle MongoDB connection events
mongoose.connection.on('connected', () => {
    console.log('Database Connection Established ✔');
});

mongoose.connection.on('error', (err) => {
    console.error('Mongoose connection error:', err);
});

mongoose.connection.on('disconnected', () => {
    console.warn('Mongoose connection disconnected');
});

// Handle application termination
process.on('SIGINT', async () => {
    await mongoose.connection.close();
    console.log('Mongoose connection closed due to application termination');
    process.exit(0);
});

process.on('SIGTERM', async () => {
    await mongoose.connection.close();
    console.log('Mongoose connection closed due to application termination');
    process.exit(0);
});

app.use(cors({
    origin: [
        'http://localhost:3000',
        'https://parceloft.vercel.app',
        'https://happy-ships-storage.s3.eu-north-1.amazonaws.com',
        'https://easypost-files.s3.us-west-2.amazonaws.com',
        'https://deliver.goshippo.com',
        'https://app.happyshipps.in',
        'https://api.happyshipps.in',
        'http://localhost:8081'
    ],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['Access-Control-Allow-Origin'],
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204
}));

// Add a pre-flight OPTIONS handler
app.options('*', cors());

// Increase the JSON payload size limit to 50MB
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true, parameterLimit: 50000 }));

app.use('/v1/api/auth', authRoutes);
app.use('/v1/api', routes);
app.use('/v1/api/admin', adminRoutes);
app.use('/v1/api/webhook', webhookRoutes);

// Swagger UI setup
// app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpecs, { explorer: true, customCssUrl: CSS_URL }));

// Connect to MongoDB before starting the server
const startServer = async () => {
    try {
        await connectToMongoDB();
        const server = app.listen(PORT, () => {
            console.log(`Server running at ${HOST_URL}:${PORT}`);
        });

        // server.requestTimeout = 15000;
        // server.headersTimeout = 5000;
        // server.keepAliveTimeout = 5000;
        // server.timeout = 20000;

        // Generate any pending bills on server start
        // await generatePendingBills();

    } catch (err) {
        console.error('Failed to start the server:', err);
    }
};

startServer();
// Start the monthly billing cron job
// startMonthlyBillingJob();

export default app;
