import serverless from 'serverless-http';
import { app } from './app';
import { connectDatabase } from './config/database';

const handleRequest = serverless(app, { binary: ['application/pdf', 'image/*'] });

/** AWS Lambda entry point. The connection is reused while the instance is warm. */
export const handler: typeof handleRequest = async (event, context) => {
  await connectDatabase();
  return handleRequest(event, context);
};
