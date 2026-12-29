import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/helpers/globalSetup.ts'],
    setupFiles: ['tests/helpers/setup.ts'],
    testTimeout: 20_000,
    hookTimeout: 120_000,
    restoreMocks: true,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      RATE_LIMIT_DISABLED: 'true',
      APP_URL: 'https://app.example.com',
      CORS_ORIGINS: 'https://app.example.com',
      JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret',
      EASYPOST_PROD_API_KEY: 'test-easypost-key',
      EASYPOST_WEBHOOK_SECRET: 'test-easypost-webhook-secret',
      SHIPPO_PROD_API_KEY: 'test-shippo-key',
      SHIPPO_WEBHOOK_TOKEN: 'test-shippo-webhook-token',
      ACCESS_KEY: 'test',
      SECRET_ACCESS_KEY: 'test',
      REGION: 'eu-north-1',
      BUCKET: 'test-bucket',
      CLIENT_ID: 'test',
      CLIENT_SECRET: 'test',
      BREAVO_API_KEY: 'test',
      ADMIN_EMAIL: 'admin-mailbox@example.com',
      ADMIN_EMAIL_PASSWORD: 'test',
    },
  },
});
