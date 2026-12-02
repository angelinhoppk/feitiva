import { defineConfig } from '@playwright/test';

// e2e against the LOCAL stack (scripts/local-stack.mjs: real Postgres + PostgREST RLS, auth/storage shim) and a production build.
// Chromium download is blocked in some sandboxes: set CHROME_PATH (defaults to the system Chrome when present).
const STACK = 'http://127.0.0.1:54321', APP = 'http://127.0.0.1:4180';
export default defineConfig({
  testDir: 'tests/e2e', testMatch: /painel-.*\.spec\.ts/, outputDir: 'test-results/.playwright', fullyParallel: false, workers: 1, retries: 0, timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: `${APP}/apps/rose-nail-studio/`, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', trace: 'off',
    launchOptions: { executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] } },
  webServer: [
    { command: 'node scripts/local-stack.mjs --reset', url: `${STACK}/health`, reuseExistingServer: false, timeout: 60_000, stdout: 'ignore' },
    { command: `sh -c 'VITE_SUPABASE_URL=${STACK} VITE_SUPABASE_ANON_KEY=$(node scripts/local-stack.mjs --print-anon-key) npx vite build --outDir dist-e2e --emptyOutDir && npx vite preview --outDir dist-e2e --port 4180 --strictPort --host 127.0.0.1'`,
      url: `${APP}/apps/rose-nail-studio/painel/`, reuseExistingServer: false, timeout: 180_000, stdout: 'ignore' },
  ],
});
