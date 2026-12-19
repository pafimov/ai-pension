import { defineConfig } from '@playwright/test';

const baseURL = process.env['E2E_BASE_URL'];
if (baseURL && !/^http:\/\/127\.0\.0\.1:\d+$/.test(baseURL)) {
  throw new Error('Нужен адрес стенда текущей копии. Запустите make e2e или make e2e-guest.');
}

export default defineConfig({
  forbidOnly: true,
  reporter: [['list'], ['../scripts/require_all_tests.mjs']],
  testDir: './e2e',
  fullyParallel: false,
  retries: 0,
  use: {
    ...(baseURL ? { baseURL } : {}),
    ...(process.env['E2E_CHROMIUM_PATH']
      ? { launchOptions: { executablePath: process.env['E2E_CHROMIUM_PATH'] } }
      : {}),
    viewport: { width: 1280, height: 900 },
  },
});
