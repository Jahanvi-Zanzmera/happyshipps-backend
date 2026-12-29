import AWS from 'aws-sdk';

// Initialize AWS S3 with environment variables
const s3 = new AWS.S3({
    accessKeyId: process.env.ACCESS_KEY!,
    secretAccessKey: process.env.SECRET_ACCESS_KEY!,
    region: process.env.REGION!
});

export const uploadToS3 = async (fileContent: Buffer, key: string): Promise<string> => {
    const bucketName = process.env.BUCKET;

    console.log('bucketName', bucketName);
    // Validate bucket name
    if (!bucketName) {
        throw new Error('S3 bucket name is not configured');
    }

    const params = {
        Bucket: bucketName,
        Key: key,
        Body: fileContent,
    };

    try {
        // First check if bucket exists
        await s3.headBucket({ Bucket: bucketName }).promise();

        // If bucket exists, proceed with upload
        const data = await s3.upload(params).promise();
        return data.Location;
    } catch (error) {
        if (error instanceof Error && 'code' in error && error.code === 'NoSuchBucket') {
            console.error(`Bucket "${bucketName}" does not exist:`, error);
            throw new Error(`S3 bucket "${bucketName}" does not exist ${error}`);
        } else if (error instanceof Error && 'code' in error && error.code === 'NotFound') {
            console.error(`Bucket "${bucketName}" not found:`, error);
            throw new Error(`S3 bucket "${bucketName}" not found ${error instanceof Error ? error.message : error}`);
        } else {
            console.error('Error uploading to S3:', error);
            throw new Error(`Failed to upload to S3: ${error instanceof Error ? error.message : error}`);
        }
    }
};
