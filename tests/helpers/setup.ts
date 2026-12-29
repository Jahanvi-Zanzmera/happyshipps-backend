import { randomUUID } from 'node:crypto';
import nock from 'nock';
import { afterAll, afterEach, beforeEach, inject, vi } from 'vitest';

// Every test file gets a database of its own, so files can run side by side.
const uri = new URL(inject('mongoUri'));
uri.pathname = `/test_${randomUUID()}`;
process.env.MONGODB_URI = uri.toString();

vi.mock('nodemailer', () => ({
  default: { createTransport: () => ({ sendMail: () => Promise.resolve() }) },
}));

beforeEach(() => {
  // A test that forgets to fake an external service fails instead of calling it.
  nock.disableNetConnect();
  nock.enableNetConnect('127.0.0.1');
});

afterEach(() => {
  nock.cleanAll();
});

afterAll(() => {
  nock.restore();
});
