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
  // The Chrome that is installed. Without this line: npx playwright install chromium
  use: { channel: 'chrome', baseURL: `http://localhost:${port}`, trace: 'retain-on-failure' },
  webServer: {
    // --bypass-lock: Vite allows one preview for each project, here every run has its own port and folder
    command: `npx vite build --mode test --logLevel warn --outDir dist-test/${port} && npx vite preview --port ${port} --strictPort --bypass-lock --outDir dist-test/${port}`,
    url: `http://localhost:${port}`,
  },
  globalTeardown: './tests/e2e/teardown.ts',
});
