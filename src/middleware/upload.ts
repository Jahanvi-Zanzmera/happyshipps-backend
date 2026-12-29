import type { RequestHandler } from 'express';
import multer, { memoryStorage } from 'multer';
import sharp from 'sharp';
import { badRequest } from '../utils/appError';
import { asyncHandler } from '../utils/http';

const MEGABYTE = 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

const parseImage = multer({ storage: memoryStorage(), limits: { fileSize: 5 * MEGABYTE, files: 1 } }).single('image');

const parseSpreadsheet = multer({
  storage: memoryStorage(),
  limits: { fileSize: 20 * MEGABYTE, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (file.originalname.toLowerCase().endsWith('.xlsx')) callback(null, true);
    else callback(badRequest('Only .xlsx files are allowed'));
  },
}).single('file');

/** Trusts the file's content, not the type or name the client claims. SVG is refused because it can run scripts. */
const verifyImage: RequestHandler = asyncHandler(async (req, _res, next) => {
  if (req.file) {
    const metadata = await sharp(req.file.buffer)
      .metadata()
      .catch(() => undefined);
    const mimeType = metadata?.format ? IMAGE_TYPES[metadata.format] : undefined;
    if (!mimeType) throw badRequest('Only PNG, JPEG, WebP and GIF images are allowed');
    req.file.mimetype = mimeType;
  }
  next();
});

export const uploadImage: RequestHandler[] = [parseImage, verifyImage];
export const uploadSpreadsheet: RequestHandler = parseSpreadsheet;
