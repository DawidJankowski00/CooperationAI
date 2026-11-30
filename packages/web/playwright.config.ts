import { defineConfig, devices } from '@playwright/test';

const port = Number(process.env['E2E_PORT']) || 4318;
const rawChannel = process.env['PLAYWRIGHT_CHANNEL'];
const useBundledChromium = rawChannel === 'chromium' || rawChannel === 'none' || rawChannel === '';
const channel = useBundledChromium ? undefined : (rawChannel ?? 'msedge');

// Runs in the installed Microsoft Edge locally by default (no browser download).
// Set PLAYWRIGHT_CHANNEL=chromium (e.g. in CI) to run in Playwright's bundled Chromium.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: true,
  reporter: [['list']],
  use: {
    ...(useBundledChromium ? devices['Desktop Chrome'] : devices['Desktop Edge']),
    ...(channel ? { channel } : {}),
    baseURL: `http://127.0.0.1:${port}`,
    locale: 'en-US',
  },
  webServer: {
    command: `vite build --mode mock --outDir dist-e2e --logLevel warn && vite build --outDir dist-live --logLevel warn && vite preview --outDir dist-e2e --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
