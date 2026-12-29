import { Request, Response, NextFunction } from 'express';

export const validateProxyRequest = (req: Request, res: Response, next: NextFunction) => {
    const { url } = req.query;

    if (!url || typeof url !== 'string') {
        return res.status(400).json({
            success: false,
            message: 'URL parameter is required',
            data: null
        });
    }

    try {
        new URL(url); // Validates URL format
        next();
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: 'Invalid URL format',
            data: null
        });
    }
};

export const validateMergeRequest = (req: Request, res: Response, next: NextFunction) => {
    const { urls } = req.body;

    if (!Array.isArray(urls) || urls.length === 0) {
        return res.status(400).json({
            success: false,
            message: 'URLs array is required and must not be empty',
            error: 'Invalid input'
        });
    }

    try {
        // Validate each URL
        for (const url of urls) {
            if (typeof url !== 'string') {
                throw new Error('URL must be a string');
            }
            new URL(url); // Validates URL format
        }
        next();
    } catch (error) {
        return res.status(400).json({
            success: false,
            message: 'Invalid URL format',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
};