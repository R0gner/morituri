import { defineConfig } from '@playwright/test';

// A port and a folder for each run, so that several agents can test at once in the same checkout. The workers inherit it.
const port = process.env['MORITURI_PORT'] ??= String(20000 + Math.floor(Math.random() * 20000));

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  // Machines that are busy with something else need longer
  expect: { timeout: 15_000 },
  workers: process.env['CI'] ? 2 : 3,
  forbidOnly: !!process.env['CI'],
  outputDir: `test-results/${port}`,
  // The Chrome that is installed. BROWSER_CHANNEL=msedge takes another one, empty the one of Playwright (npx playwright install chromium)
  // Drawn by the processor, and the graphics chip is not even opened: a test must never be able to take down the machine it runs on
  use: {
    channel: process.env['BROWSER_CHANNEL'] ?? 'chrome', baseURL: `http://localhost:${port}`, trace: 'retain-on-failure',
    launchOptions: { args: ['--render-node-override=/dev/null', '--disable-accelerated-video-decode', '--disable-accelerated-video-encode'] },
  },
  webServer: {
    // --bypass-lock: Vite allows one preview for each project, here every run has its own port and folder
    command: `npx vite build --mode test --logLevel warn --outDir dist-test/${port} && npx vite preview --port ${port} --strictPort --bypass-lock --outDir dist-test/${port}`,
    url: `http://localhost:${port}`,
  },
  globalTeardown: './tests/e2e/teardown.ts',
});
