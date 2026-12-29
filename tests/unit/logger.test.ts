import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios';
import { describe, expect, it } from 'vitest';
import { redact } from '../../src/utils/logger';

describe('redact', () => {
  it('hides credentials and contact details at any depth', () => {
    const value = redact({ orderId: 'HS_1', user: { password: 'x', email: 'a@b.c', accessToken: 'y' } });
    expect(value).toEqual({
      orderId: 'HS_1',
      user: { password: '[REDACTED]', email: '[REDACTED]', accessToken: '[REDACTED]' },
    });
  });

  it('drops the request of a failed HTTP call, which carries the API key', () => {
    const config: InternalAxiosRequestConfig = {
      url: 'https://carrier.example.com/v2/orders?token=SECRET',
      method: 'post',
      headers: new AxiosHeaders({ Authorization: 'Bearer SECRET' }),
      data: 'SECRET',
    };
    const text = JSON.stringify(redact(new AxiosError('failed', 'ERR_BAD_RESPONSE', config)));
    expect(text).toContain('carrier.example.com');
    expect(text).not.toContain('SECRET');
  });
});
