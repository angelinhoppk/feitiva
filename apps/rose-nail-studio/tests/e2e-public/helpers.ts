import { expect, type Page } from '@playwright/test';

export const WIDTHS = [320, 390, 768, 1024, 1440] as const;

/** collects console errors, uncaught exceptions and failed/4xx-5xx responses (the 401/403 of intentional probes are the tests' own business) */
export function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console.error: ' + m.text()); });
  page.on('requestfailed', (r) => { if (!r.failure()?.errorText.includes('ERR_ABORTED')) problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`http ${r.status()}: ${r.url()}`); });
  return problems;
}

/** scroll through the page so lazy images load, then assert every <img> decoded */
export async function expectImagesOk(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    scrollTo(0, 0);
    // off-screen lazy images (horizontal strips, far down) are forced to load so a broken file is still caught
    document.querySelectorAll('img[loading=lazy]').forEach((i) => ((i as HTMLImageElement).loading = 'eager'));
  });
  await page.waitForFunction(() => [...document.images].every((i) => i.complete), null, { timeout: 15_000 });
  const broken = await page.evaluate(() => [...document.images].filter((i) => !(i.complete && i.naturalWidth > 0)).map((i) => i.currentSrc || i.src));
  expect(broken, 'broken images').toEqual([]);
}

export async function expectNoHScroll(page: Page) {
  const w = await page.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth }));
  expect(w.s, `scrollWidth ${w.s} > clientWidth ${w.c}`).toBeLessThanOrEqual(w.c);
}
