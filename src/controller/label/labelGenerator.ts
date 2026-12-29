import { createCanvas, registerFont } from 'canvas';
import { ShipmentLabelData } from '../../types/shipmentLabelData';
import bwipjs from 'bwip-js';
import path from 'path';

// Register fonts with correct path
registerFont(path.join(__dirname, '../../assets/fonts/Helvetica.ttf'), { family: 'Helvetica' });
registerFont(path.join(__dirname, '../../assets/fonts/Helvetica-Bold.ttf'), { family: 'Helvetica', weight: 'bold' });

// Add letter spacing helper function at the top of generateShipmentLabel
const drawTextWithSpacing = (ctx: any, text: string, x: number, y: number, spacing: number) => {
    let currentX = x;
    for (let char of text) {
        ctx.fillText(char, currentX, y);
        currentX += ctx.measureText(char).width + spacing;
    }
};

// Add line breaking helper function
const breakTextIntoLines = (ctx: any, text: string, maxWidth: number): string[] => {
    const words = text.split(' ');
    const lines = [];
    let currentLine = words[0];

    for (let i = 1; i < words.length; i++) {
        const word = words[i];
        const width = ctx.measureText(currentLine + ' ' + word).width;
        if (width < maxWidth) {
            currentLine += ' ' + word;
        } else {
            lines.push(currentLine);
            currentLine = word;
        }
    }
    lines.push(currentLine);
    return lines;
};

export const generateShipmentLabel = async (data: ShipmentLabelData): Promise<Buffer> => {
    try {
        // Create canvas with shipping label dimensions
        const canvas = createCanvas(400, 600);
        const ctx = canvas.getContext('2d');

        // Set white background
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, 400, 600);

        // Set default styles
        ctx.fillStyle = 'black';
        ctx.strokeStyle = '#000000';

        // Draw outer border
        ctx.lineWidth = 2;
        ctx.strokeRect(5, 5, 390, 590);

        // Shipper section
        ctx.font = 'bold 14px Helvetica';
        drawTextWithSpacing(ctx, 'SHIPPER / SENDER', 10, 30, 0.5);

        // Modified shipper address
        const shipperAddress = [
            data.shipper.name.toUpperCase(),
        ].filter(Boolean);

        ctx.font = 'bold 12px Helvetica';
        drawTextWithSpacing(ctx, shipperAddress[0], 10, 55, 0.3);

        // Draw horizontal line with proper spacing after shipper name
        ctx.beginPath();
        ctx.moveTo(5, 75);
        ctx.lineTo(395, 75);
        ctx.stroke();

        // Service label and value in their own section
        ctx.font = 'bold 14px Helvetica';
        drawTextWithSpacing(ctx, 'SERVICE', 10, 100, 0.5);

        ctx.font = 'bold 14px Helvetica';
        drawTextWithSpacing(ctx, data.shipment.serviceName, 10, 125, 0.3);

        // Draw horizontal line after service
        ctx.beginPath();
        ctx.moveTo(5, 145);
        ctx.lineTo(395, 145);
        ctx.stroke();

        // Add more space before consignee section
        ctx.font = 'bold 14px Helvetica';
        drawTextWithSpacing(ctx, 'CONSIGNEE', 10, 180, 0.5);

        // Consignee address with adjusted spacing
        const consigneeAddress = [
            data.consignee.name.toUpperCase(),
            ...breakTextIntoLines(ctx, data.consignee.street1.toUpperCase(), 200),
            data.consignee.street2.toUpperCase(),
            data.consignee.city.toUpperCase(),
            `${data.consignee.state.toUpperCase()}, ${data.consignee.zip}`,
            data.consignee.country.toUpperCase(),
        ].filter(Boolean);

        let y = 205;
        ctx.font = 'bold 18px Helvetica';
        consigneeAddress.forEach(line => {
            drawTextWithSpacing(ctx, line, 10, y, 0.3);
            y += 20;
        });

        // Add phone number
        ctx.font = 'bold 18px Helvetica';
        drawTextWithSpacing(ctx, `PH: ${data.consignee.phone}`, 10, y, 0.3);

        // Draw horizontal line after consignee section with significantly more space
        y += 70;
        ctx.beginPath();
        ctx.moveTo(5, y);
        ctx.lineTo(395, y);
        ctx.stroke();

        // Parcel number section with adjusted spacing
        y += 40;
        ctx.font = 'bold 14px Helvetica';
        ctx.fillText(`PARCEL NUMBER:`, 10, y);

        // Display tracking number on the same line
        const parcelTextWidth = ctx.measureText('PARCEL NUMBER:').width;
        ctx.font = '14px Helvetica';
        ctx.fillText(`${data.shipment.trackingNumber || 'N/A'}`, 15 + parcelTextWidth, y);

        // Generate barcode
        const barcodeBuffer = await bwipjs.toBuffer({
            bcid: 'code128',
            text: data.orderId,
            scale: 3,
            height: 10,
            includetext: true,
            textxalign: 'center',
            textsize: 8,
        });

        // Create an image from the barcode buffer
        const barcodeImage = await createCanvas(200, 40);
        const barcodeCtx = barcodeImage.getContext('2d');
        const img = await loadImage(barcodeBuffer);
        barcodeCtx.drawImage(img, 0, 0, 200, 40);

        // Draw barcode
        const startX = 100;
        ctx.drawImage(barcodeImage, startX, 470, 200, 40);

        // Additional shipment details
        ctx.font = '12px Helvetica';
        ctx.fillText(`SHIPPER REF: ${data.orderId}`, 10, 560);
        ctx.fillText('BILL TO SENDER', 290, 560);

        // Convert canvas to buffer
        return canvas.toBuffer('image/png');
    } catch (error) {
        console.error('Error generating label:', error);
        throw error;
    }
};

// Helper function to load image from buffer
function loadImage(buffer: Buffer): Promise<any> {
    const { Image } = require('canvas');
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = buffer;
    });
}
