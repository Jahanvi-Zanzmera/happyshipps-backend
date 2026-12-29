import type { Request, Response } from 'express';
import { app } from '../src/app';
import { connectDatabase } from '../src/config/database';

/** Vercel entry point. The connection is reused while the instance is warm. */
export default async function handler(req: Request, res: Response): Promise<void> {
  await connectDatabase();
  app(req, res);
}
