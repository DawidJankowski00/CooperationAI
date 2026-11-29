import { defineConfig, devices } from '@playwright/test';

const port = 4318;

// Runs in the installed Microsoft Edge (no browser download). The app is built with the example
// data (mode "mock") and served by `vite preview`.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: true,
  reporter: [['list']],
  use: {
    ...devices['Desktop Edge'],
    channel: 'msedge',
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
