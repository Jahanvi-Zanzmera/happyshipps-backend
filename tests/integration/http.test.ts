import { createHmac } from 'node:crypto';
import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { bodyOf, send } from '../helpers/api';
import { useDatabase } from '../helpers/database';
import { bearer, createUser, postalAddress } from '../helpers/fixtures';

const EASYPOST_SECRET = 'test-easypost-webhook-secret';
const sign = (body: string): string =>
  `hmac-sha256-hex=${createHmac('sha256', EASYPOST_SECRET).update(body).digest('hex')}`;

useDatabase();

describe('responses', () => {
  it('carry security headers and hide the framework', async () => {
    const { headers } = await send('get', '/welcome');
    expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff' });
    expect(headers['strict-transport-security']).toBeDefined();
    expect(headers['x-powered-by']).toBeUndefined();
  });

  it('allow known origins only', async () => {
    const known = await send('get', '/welcome').set('Origin', 'https://app.example.com');
    const unknown = await send('get', '/welcome').set('Origin', 'https://evil.example');
    expect(known.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(unknown.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('use one format for malformed JSON, oversized bodies and unknown routes', async () => {
    const malformed = await send('post', '/auth/sign-in').type('json').send('{"email":');
    const oversized = await send('post', '/auth/sign-in').send({ email: 'x'.repeat(3 * 1024 * 1024) });
    const unknown = await send('get', '/nothing', bearer(await createUser()));
    expect([malformed.status, oversized.status, unknown.status]).toEqual([400, 413, 404]);
    for (const { body } of [malformed, oversized, unknown]) {
      expect(body).toEqual({ success: false, message: expect.any(String), data: [] });
    }
  });

  it('never contain details of a failed call to a carrier', async () => {
    nock('https://api.easypost.com').post('/v2/addresses').reply(500, { error: { message: 'internal' } });
    const response = await send('post', '/user/address', bearer(await createUser())).send({
      address: postalAddress,
      addressType: 'PICKUP',
    });
    expect(response.status).toBe(502);
    expect(response.text).not.toMatch(/test-easypost-key|Bearer|stack|axios/i);
  });
});

describe('webhooks', () => {
  it('without a valid signature are refused', async () => {
    const body = JSON.stringify({ description: 'tracker.updated' });
    const unsigned = await send('post', '/webhook/easypost').type('json').send(body);
    const changed = await send('post', '/webhook/easypost')
      .type('json')
      .set('X-Hmac-Signature', sign(body))
      .send(body.replace('updated', 'created'));
    const empty = await send('post', '/webhook/easypost');
    const shippo = await send('post', '/webhook/shippo?token=wrong').send({});
    expect([unsigned.status, changed.status, empty.status, shippo.status]).toEqual([401, 401, 401, 401]);
  });
});

describe('uploads', () => {
  const upload = async (content: Buffer, filename: string) =>
    send('post', '/admin/create-rate', bearer(await createUser({ role: 'ADMIN' })))
      .field('data', '{}')
      .attach('image', content, { filename, contentType: 'image/png' });

  it('are checked by content, not by the claimed type', async () => {
    const response = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), 'a.png');
    expect(response.status).toBe(400);
    expect(bodyOf(response).message).toBe('Only PNG, JPEG, WebP and GIF images are allowed');
  });

  it('have a size limit', async () => {
    expect((await upload(Buffer.alloc(6 * 1024 * 1024), 'a.png')).status).toBe(400);
  });
});
