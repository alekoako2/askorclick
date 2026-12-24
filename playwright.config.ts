import { defineConfig, devices } from '@playwright/test';

const PORT = 4871;

/** The built examples in real browsers, wide and on a phone. */
export default defineConfig({
  testDir: 'tests/browser',
  workers: 2,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: 'retain-on-failure' },
  webServer: {
    command: `vite preview examples --host 127.0.0.1 --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: false,
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'], testIgnore: '**/phone.spec.ts' },
    { name: 'webkit', use: devices['Desktop Safari'], testIgnore: '**/phone.spec.ts' },
    { name: 'iphone', use: devices['iPhone 15'], testMatch: '**/phone.spec.ts' },
  ],
});
