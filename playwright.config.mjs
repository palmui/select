import { defineConfig } from '@playwright/test';

const chromiumCdp = /@chromium-cdp/;

export default defineConfig({
  forbidOnly: !!process.env.CI,
  testDir: 'tests/browser',
  timeout: 15000,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' }, grepInvert: chromiumCdp },
    { name: 'webkit', use: { browserName: 'webkit' }, grepInvert: chromiumCdp },
  ],
  webServer: {
    command: 'npm run serve',
    url: 'http://127.0.0.1:5174/tests/browser/fixture.html',
    reuseExistingServer: !process.env.CI,
  },
});
