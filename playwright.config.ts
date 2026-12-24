import { defineConfig, devices } from '@playwright/test';

const chrome = process.env.CHROME;
export default defineConfig({
  testDir: 'tests/e2e',
  workers: process.env.CI ? 1 : 2,
  timeout: 60_000,
  use: { baseURL: 'http://localhost:4480' },
  webServer: {
    command: 'node node_modules/astro/bin/astro.mjs preview --port 4480',
    url: 'http://localhost:4480',
    reuseExistingServer: true,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: chrome
          ? {
              executablePath: chrome,
              args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'],
            }
          : {},
      },
    },
    {
      name: 'phone',
      use: {
        ...devices['Pixel 7'],
        launchOptions: chrome
          ? {
              executablePath: chrome,
              args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu'],
            }
          : {},
      },
    },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
