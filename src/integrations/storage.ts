import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { requireConfig } from '../config/env';

let client: S3Client | undefined;

const getClient = (): S3Client => {
  client ??= new S3Client({
    region: requireConfig('REGION'),
    credentials: {
      accessKeyId: requireConfig('ACCESS_KEY'),
      secretAccessKey: requireConfig('SECRET_ACCESS_KEY'),
    },
  });
  return client;
};

/** Uploads a file and returns its URL. */
export const uploadFile = async (content: Buffer, key: string, contentType: string): Promise<string> => {
  const bucket = requireConfig('BUCKET');
  await getClient().send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: content, ContentType: contentType }));
  return `https://${bucket}.s3.${requireConfig('REGION')}.amazonaws.com/${key}`;
};
