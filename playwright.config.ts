import { defineConfig } from '@playwright/test';

/** Needs a running Grafana: `docker compose up -d`, then `npm run e2e`. */
export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.GRAFANA_URL ?? 'http://localhost:3000',
    viewport: { width: 1500, height: 1000 },
    launchOptions: { executablePath: process.env.CHROME_PATH },
  },
});
