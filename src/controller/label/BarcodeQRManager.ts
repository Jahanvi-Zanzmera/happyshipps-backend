import bwipjs from 'bwip-js';
import { uploadToS3 } from '../../service/aws/s3Service';

// Function to generate QR code and upload to S3
// export const generateQRCode = async (data: string, key: string): Promise<string> => {
//     try {
//         const qrCodeUrl = await QRCode.toDataURL(data);
//         const buffer = Buffer.from(qrCodeUrl.split(',')[1], 'base64');
//         return await uploadToS3(buffer, key);
//     } catch (error) {
//         throw new Error('Error generating and uploading QR code: ' + error);
//     }
// };

export const generateBarcode = async (data: string): Promise<Buffer> => {
    try {
        const barcode = await bwipjs.toBuffer({
            bcid: 'code128',
            text: data,
            scale: 3,
            height: 10,
            includetext: true,
            textxalign: 'center',
        });
        return barcode;
    } catch (error) {
        throw new Error('Error generating Barcode: ' + error);
    }
};
