import nock from 'nock';
import { PDFDocument } from 'pdf-lib';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { mergeLabels } from '../../src/services/labelMerger';

const HOST = 'https://deliver.goshippo.com';

describe('mergeLabels', () => {
  it.each([
    'http://deliver.goshippo.com/a.pdf',
    'https://169.254.169.254/latest/meta-data',
    'https://deliver.goshippo.com.evil.example/a.pdf',
    'https://deliver.goshippo.com@evil.example/a.pdf',
    'https://deliver.goshippo.com:8443/a.pdf',
    'file:///etc/passwd',
    'not a url',
  ])('refuses %s', async (url) => {
    await expect(mergeLabels([url])).rejects.toMatchObject({ status: 400 });
  });

  it('does not follow redirects', async () => {
    nock(HOST).get('/a.pdf').reply(302, undefined, { Location: 'http://169.254.169.254/' });
    await expect(mergeLabels([`${HOST}/a.pdf`])).rejects.toMatchObject({ response: { status: 302 } });
  });

  it('combines PDF and image labels in the given order', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 200]);
    pdf.addPage([100, 200]);
    const image = await sharp({ create: { width: 4, height: 6, channels: 3, background: 'white' } }).png().toBuffer();
    nock(HOST).get('/a.pdf').reply(200, Buffer.from(await pdf.save()));
    nock(HOST).get('/b.png').reply(200, image);

    const merged = await PDFDocument.load(await mergeLabels([`${HOST}/a.pdf`, `${HOST}/b.png`]));
    expect(merged.getPages().map((page) => page.getWidth())).toEqual([100, 100, 288]);
  });
});
