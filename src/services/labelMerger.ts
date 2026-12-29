import axios from 'axios';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { AppError, badRequest } from '../utils/appError';
import { mapWithConcurrency } from '../utils/concurrency';

/** Only label storage may be fetched, so the server cannot be used to reach other hosts. */
const ALLOWED_HOSTS = [
  'easypost-files.s3.us-west-2.amazonaws.com',
  'deliver.goshippo.com',
  'happy-ships-storage.s3.eu-north-1.amazonaws.com',
];
const MAX_LABEL_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 10_000;
const CONCURRENT_DOWNLOADS = 5;
const PDF_SIGNATURE = '%PDF';
const POINTS_PER_INCH = 72;
const PAGE_WIDTH = 4 * POINTS_PER_INCH;
const PAGE_HEIGHT = 6 * POINTS_PER_INCH;

const assertAllowed = (value: string): void => {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (!url) throw badRequest('Invalid URL format');
  const isAllowed = url.protocol === 'https:' && url.port === '' && ALLOWED_HOSTS.includes(url.hostname);
  if (!isAllowed) throw badRequest('Domain not allowed');
};

const download = async (url: string): Promise<Buffer> => {
  const { data } = await axios.get<ArrayBuffer>(url, {
    responseType: 'arraybuffer',
    timeout: TIMEOUT_MS,
    maxRedirects: 0,
    maxContentLength: MAX_LABEL_BYTES,
    headers: { Accept: 'image/*, application/pdf' },
  });
  return Buffer.from(data);
};

const appendLabel = async (target: PDFDocument, content: Buffer): Promise<void> => {
  if (content.subarray(0, PDF_SIGNATURE.length).toString('latin1') === PDF_SIGNATURE) {
    const source = await PDFDocument.load(content);
    const pages = await target.copyPages(source, source.getPageIndices());
    pages.forEach((page) => target.addPage(page));
    return;
  }
  const image = await target.embedPng(await sharp(content).png().toBuffer());
  target
    .addPage([PAGE_WIDTH, PAGE_HEIGHT])
    .drawImage(image, { x: 0, y: 0, width: PAGE_WIDTH, height: PAGE_HEIGHT });
};

/** Combines label files, PDFs or images, into one printable PDF. */
export const mergeLabels = async (urls: string[]): Promise<Buffer> => {
  urls.forEach(assertAllowed);
  const labels = await mapWithConcurrency(urls, CONCURRENT_DOWNLOADS, download);
  const merged = await PDFDocument.create();
  for (const label of labels) {
    try {
      await appendLabel(merged, label);
    } catch (cause) {
      throw new AppError(422, 'A label file could not be read', { cause });
    }
  }
  return Buffer.from(await merged.save());
};
