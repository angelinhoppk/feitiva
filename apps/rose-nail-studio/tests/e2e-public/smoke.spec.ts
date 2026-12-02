import { test, expect } from '@playwright/test';
import { WIDTHS, expectImagesOk, expectNoHScroll, watch } from './helpers';

const pages = [
  ['home', ''], ['servicos', 'servicos/'], ['galeria', 'galeria/'], ['estudio', 'estudio/'], ['faq', 'faq/'], ['privacidade', 'privacidade/'], ['agendar', 'agendar/'],
] as const;

for (const [name, path] of pages) {
  for (const w of WIDTHS) {
    test(`${name} @${w}: no horizontal scroll, images ok, no console errors`, async ({ page }) => {
      const problems = watch(page);
      await page.setViewportSize({ width: w, height: w >= 1024 ? 900 : 844 });
      await page.goto(path, { waitUntil: 'networkidle' });
      await expect(page.locator('h1').first()).toBeVisible();
      await expectNoHScroll(page);
      await expectImagesOk(page);
      await page.screenshot({ path: `test-results/screenshots/${name}-${w}.png`, fullPage: true });
      expect(problems).toEqual([]);
    });
  }
}
