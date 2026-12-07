import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { AI_ENV, AI_URL, API_URL, SERVER_ENV, WEB_URL } from './support/env.js';

const root = path.resolve(import.meta.dirname, '..');
const ci = Boolean(process.env.CI);
const inherited = process.env as Record<string, string>;

export default defineConfig({
  testDir: './journeys',
  // The journeys share one database and one mail inbox, so they take turns.
  workers: 1,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  outputDir: './test-results',
  reporter: [
    [ci ? 'github' : 'list'],
    ['html', { open: 'never', outputFolder: './playwright-report' }],
  ],
  use: {
    baseURL: WEB_URL,
    locale: 'en-GB',
    timezoneId: 'Asia/Karachi',
    // Skips the intro screen and the scroll motion, which only slow a journey down.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      // CI installs Playwright's own browser. A developer's Chrome saves that download.
      use: { ...devices['Desktop Chrome'], ...(!ci && { channel: 'chrome' }) },
    },
  ],
  // The built app, as it would be deployed. All are started afresh for each run.
  webServer: [
    {
      command: 'uv run --directory ai-service uvicorn app.main:app --port 8100',
      cwd: root,
      env: { ...inherited, ...AI_ENV },
      url: `${AI_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npx tsx e2e/support/seed.ts && node server/dist/index.js',
      cwd: root,
      env: { ...inherited, ...SERVER_ENV },
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command:
        'npm run build -w @casebridge/client -- --outDir dist-e2e && ' +
        'npm run preview -w @casebridge/client -- --outDir dist-e2e --port 5174 --strictPort',
      cwd: root,
      env: { ...inherited, VITE_API_URL: API_URL },
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
  ],
});
