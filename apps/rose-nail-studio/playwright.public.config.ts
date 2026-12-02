import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';

// Public site + booking e2e. Own stack (separate from the dashboard's playwright.config.ts): PostgREST on :3001 against database
// rn_e2e, built app on :4174 (dist-e2e-public). Chromium download (cdn.playwright.dev) can be blocked: system Chrome is used instead.
const exe = process.env.CHROME_BIN ?? (existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);
const web = Number(process.env.E2E_WEB_PORT ?? 4174), rest = Number(process.env.E2E_REST_PORT ?? 3001);

export default defineConfig({
  testDir: 'tests/e2e-public',
  timeout: 90_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  outputDir: 'test-results/.playwright-public',
  use: {
    baseURL: `http://127.0.0.1:${web}/apps/rose-nail-studio/`,
    locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    launchOptions: { executablePath: exe, args: ['--no-sandbox'] },
  },
  webServer: [
    { command: 'node scripts/e2e-postgrest.mjs', url: `http://127.0.0.1:${rest}/`, reuseExistingServer: true, timeout: 30_000, stdout: 'ignore' },
    { command: 'node scripts/e2e-serve.mjs', url: `http://127.0.0.1:${web}/apps/rose-nail-studio/`, reuseExistingServer: true, timeout: 30_000, stdout: 'ignore' },
  ],
});
