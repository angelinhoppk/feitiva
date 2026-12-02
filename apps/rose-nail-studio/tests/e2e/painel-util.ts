import { expect, type Page } from '@playwright/test';
import pg from 'pg';

export const OWNER = { email: 'owner@exemplo.test', pass: process.env.RN_DEV_OWNER_PASSWORD ?? 'local-owner-pass' };
export const STAFF = { email: 'equipe@exemplo.test', pass: process.env.RN_DEV_STAFF_PASSWORD ?? 'local-staff-pass' };
export const SHOTS = 'test-results/screenshots';
const TZ = 'America/Sao_Paulo';

export const dbq = async (sql: string, params: unknown[] = []) => {
  const c = new pg.Client({ connectionString: 'postgres://postgres:postgres@127.0.0.1:5432/rn_dev' }); await c.connect();
  try { return (await c.query(sql, params)).rows; } finally { await c.end(); }
};
const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const dow = (k: string) => new Date(k + 'T12:00:00Z').getUTCDay();
/** nearest date (in the studio tz) that is open (Tue-Sat) and at least `minDays` ahead (future) or behind (negative) */
export function openDay(offset: number): string {
  let n = offset; const step = offset < 0 ? -1 : 1;
  for (;;) { const k = key(new Date(Date.now() + n * 864e5)); if (![0, 1].includes(dow(k))) return k; n += step; }
}
export const br = (k: string) => k.split('-').reverse().join('/');

export async function login(page: Page, who: { email: string; pass: string }) {
  await page.goto('painel/');
  await page.getByLabel('E-mail').fill(who.email); await page.getByLabel('Senha').fill(who.pass);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL(/painel\/app/);
  await expect(page.locator('#main')).toBeVisible();
}
/** collects uncaught errors and console.error so every test can assert a clean run */
export function watch(page: Page) {
  const errs: string[] = [];
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
  return errs;
}
export const goto = async (page: Page, hash: string) => { await page.goto('painel/app/#' + hash); await page.reload(); await expect(page.locator('#main')).toBeVisible(); };
