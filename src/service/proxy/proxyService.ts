import axios, { AxiosResponse } from 'axios';
import { BadRequestError } from '../../middleware/utils/errors';
import { PDFDocument, rgb } from 'pdf-lib';
import sharp from 'sharp';

export class ProxyService {
    private readonly allowedDomains = [
        'easypost-files.s3.us-west-2.amazonaws.com',
        'deliver.goshippo.com',
        'happy-ships-storage.s3.eu-north-1.amazonaws.com'
    ];

    private validateUrl(url: string): void {
        const urlObj = new URL(url);
        if (!this.allowedDomains.includes(urlObj.hostname)) {
            throw new BadRequestError('Domain not allowed');
        }
    }

    private async convertImageToPdf(imageBuffer: Buffer): Promise<Uint8Array> {
        try {
            const pdfDoc = await PDFDocument.create();

            // Convert image to PNG format with higher quality
            const pngBuffer = await sharp(imageBuffer)
                .png({
                    quality: 100,
                    compressionLevel: 0  // 0 = no compression, 9 = maximum compression
                })
                .toBuffer();

            // Convert PNG to base64
            const pngBase64 = pngBuffer.toString('base64');

            // Embed the PNG image
            const pngImage = await pdfDoc.embedPng(pngBase64);

            // Standard 4x6 inches at 72 DPI (PDF points)
            const pageWidth = 4 * 72;  // 4 inches * 72 points per inch = 288 points
            const pageHeight = 6 * 72; // 6 inches * 72 points per inch = 432 points

            // Add a page with exact 4x6 dimensions
            const page = pdfDoc.addPage([pageWidth, pageHeight]);

            // Draw the image to fill the entire 4x6 page
            page.drawImage(pngImage, {
                x: 0,
                y: 0,
                width: pageWidth,
                height: pageHeight,
            });

            return await pdfDoc.save();
        } catch (error) {
            console.error('Error converting image to PDF:', error);
            throw error;
        }
    }

    private isImageUrl(url: string): boolean {
        const imageExtensions = ['.png', '.jpg', '.jpeg', '.gif'];
        return imageExtensions.some(ext => url.toLowerCase().includes(ext));
    }

    public async fetchShippingLabel(url: string): Promise<AxiosResponse> {
        this.validateUrl(url);

        // Check if running in API Gateway
        const isApiGateway = process.env.LIVE_HOST_URL?.includes('execute-api');

        return await axios.get(url, {
            responseType: isApiGateway ? 'arraybuffer' : 'stream',
            timeout: 10000,
            headers: {
                'Accept': 'image/*, application/pdf, */*',
                'User-Agent': 'HappyShips-Proxy/1.0'
            },
            maxContentLength: Infinity,
            maxBodyLength: Infinity
        });
    }

    public async mergePdfs(urls: string[]): Promise<string> {
        try {
            // Validate all URLs
            urls.forEach(url => this.validateUrl(url));

            // Fetch all files and convert images to PDFs if necessary
            const pdfBuffers = await Promise.all(
                urls.map(async url => {
                    const response = await axios.get(url, {
                        responseType: 'arraybuffer',
                        timeout: 10000,
                        headers: {
                            'Accept': 'image/*, application/pdf',
                            'User-Agent': 'HappyShips-Proxy/1.0'
                        }
                    });

                    if (this.isImageUrl(url)) {
                        // Convert image to PDF
                        return await this.convertImageToPdf(response.data);
                    }
                    return response.data;
                })
            );

            // Create a new PDF document
            const mergedPdf = await PDFDocument.create();

            // Load and copy pages from each PDF
            for (const pdfBuffer of pdfBuffers) {
                const pdf = await PDFDocument.load(pdfBuffer);
                const pages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
                pages.forEach(page => mergedPdf.addPage(page));
            }

            // Save the merged PDF as base64
            const mergedPdfBytes = await mergedPdf.save();
            return Buffer.from(mergedPdfBytes).toString('base64');

        } catch (error) {
            console.error('Error in mergePdfs:', error);
            throw error;
        }
    }
}