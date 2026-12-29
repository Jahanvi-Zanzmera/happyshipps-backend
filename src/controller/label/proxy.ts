import { Request, Response } from 'express';
import { ProxyService } from '../../service/proxy/proxyService';

export const getShippingLabel = async (req: Request, res: Response) => {
    try {
        const { url } = req.query;

        if (!url || typeof url !== 'string') {
            return res.status(400).json({
                success: false,
                message: 'URL is required',
                data: null
            });
        }

        const proxyService = new ProxyService();
        const response = await proxyService.fetchShippingLabel(url);

        // Check if running in Lambda by checking the API Gateway URL
        const isApiGateway = process.env.LIVE_HOST_URL?.includes('execute-api');
        
        if (isApiGateway) {
            // Handle arraybuffer response
            const buffer = Buffer.from(response.data);
            
            return res.status(200).send({
                statusCode: 200,
                headers: {
                    'Content-Type': response.headers['content-type'],
                    'Content-Disposition': response.headers['content-disposition'] || 'inline',
                    'Access-Control-Allow-Origin': '*',
                    'Access-Control-Allow-Methods': 'GET, OPTIONS',
                },
                body: buffer.toString('base64'),
                isBase64Encoded: true
            });
        }

        // For local development, stream the response
        res.setHeader('Content-Type', response.headers['content-type']);
        res.setHeader('Content-Disposition', response.headers['content-disposition'] || 'inline');
        response.data.pipe(res);

    } catch (error) {
        console.error('Error proxying shipping label:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch shipping label',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
};

export const mergePdfLabels = async (req: Request, res: Response) => {
    try {
        const { urls } = req.body;

        // Basic validation
        if (!Array.isArray(urls) || urls.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'URLs array is required and must not be empty',
                error: 'Invalid input'
            });
        }

        // Validate each URL
        for (const url of urls) {
            if (typeof url !== 'string' || !url.startsWith('http')) {
                return res.status(400).json({
                    success: false,
                    message: 'All URLs must be valid strings',
                    error: 'Invalid URL format'
                });
            }
        }

        const proxyService = new ProxyService();
        const mergedPdfBase64 = await proxyService.mergePdfs(urls);

        return res.status(200).json({
            success: true,
            data: {
                mergedPdfUrl: `data:application/pdf;base64,${mergedPdfBase64}`
            },
            message: 'PDFs merged successfully'
        });

    } catch (error) {
        console.error('Error merging PDFs:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to merge PDFs',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
};