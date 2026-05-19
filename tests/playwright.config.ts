import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './integration',
  testMatch: '**/*.e2e.ts',
  timeout: 30_000,
  retries: process.env['CI'] ? 2 : 0,
  use: {
    baseURL: process.env['WEB_BASE_URL'] ?? 'http://localhost:3001',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  reporter: process.env['CI'] ? 'github' : 'list',
});
