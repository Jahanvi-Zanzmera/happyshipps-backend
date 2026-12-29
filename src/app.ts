import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { corsOptions } from './config/cors';
import { env } from './config/env';
import { parseBody } from './middleware/bodyParsers';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import { adminRoutes } from './routes/adminRoutes';
import { authRoutes } from './routes/authRoutes';
import { customerRoutes } from './routes/customerRoutes';
import { webhookRoutes } from './routes/webhookRoutes';

/** The Express app without a database connection, so every entry point and test can share it. */
export const app = express();

app.set('trust proxy', env.trustProxy);
// Keeps query values plain strings: `?a[$ne]=1` never becomes an object.
app.set('query parser', 'simple');

app.use(helmet());
app.use(cors(corsOptions));
app.use(apiLimiter);
app.use(parseBody);

app.use('/v1/api/auth', authRoutes);
app.use('/v1/api/webhook', webhookRoutes);
// Before the customer routes, which ask for a token on every path they do not know.
app.use('/v1/api/admin', adminRoutes);
app.use('/v1/api', customerRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
