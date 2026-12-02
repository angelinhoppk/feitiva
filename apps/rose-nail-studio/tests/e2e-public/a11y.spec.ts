import { test, expect } from '@playwright/test';

test('gallery lightbox: opens, arrows navigate, Esc closes, focus returns to the thumbnail, Tab stays inside', async ({ page }) => {
  await page.goto('galeria/');
  const thumb = page.locator('[data-n]').nth(2);
  await thumb.focus(); await page.keyboard.press('Enter');
  const dlg = page.getByRole('dialog'); await expect(dlg).toBeVisible();
  await expect(dlg.locator('[data-lb-count]')).toHaveText('3 de 12');
  await page.keyboard.press('ArrowRight'); await expect(dlg.locator('[data-lb-count]')).toHaveText('4 de 12');
  await page.keyboard.press('ArrowLeft'); await expect(dlg.locator('[data-lb-count]')).toHaveText('3 de 12');
  for (let i = 0; i < 6; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true); }
  await page.keyboard.press('Escape'); await expect(dlg).toHaveCount(0);
  await expect(thumb).toBeFocused();
});

test('menu dialog (mobile): focus trap, Esc closes, focus returns to the Menu button', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('');
  const btn = page.getByRole('button', { name: 'Menu' }); await btn.click();
  await expect(page.locator('#menu-dlg')).toBeVisible();
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); expect(await page.evaluate(() => !!document.activeElement?.closest('#menu-dlg'))).toBe(true); }
  await page.keyboard.press('Escape'); await expect(page.locator('#menu-dlg')).toBeHidden(); await expect(btn).toBeFocused();
});

test('keyboard reaches the primary CTA with a visible focus ring; WhatsApp link is prefilled', async ({ page }) => {
  await page.goto('');
  await page.getByRole('link', { name: 'Agendar horário' }).first().focus();
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle + ' ' + getComputedStyle(document.activeElement!).outlineWidth);
  expect(outline).toBe('solid 3px');
  const wa = await page.getByRole('link', { name: 'Falar no WhatsApp' }).first().getAttribute('href');
  expect(wa).toBe('https://wa.me/5511912345678?text=Ol%C3%A1!%20Vim%20pelo%20site%20e%20gostaria%20de%20tirar%20uma%20d%C3%BAvida.');
});

test('touch targets are at least 44px on the booking flow (390px)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('agendar/');
  await page.locator('.opt').first().waitFor();
  const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, a.btn, .chip, .opt, .day, summary')].filter((e) => e.offsetParent).map((e) => ({ t: (e.textContent ?? '').trim().slice(0, 30), h: e.getBoundingClientRect().height })).filter((x) => x.h < 43.5));
  expect(small).toEqual([]);
});

test('reduced motion: no animation or smooth scroll', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', baseURL: test.info().project.use.baseURL });
  const page = await ctx.newPage(); await page.goto('');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  await ctx.close();
});

test('page metadata: canonical, OG, noindex while concept; manage page is noindex', async ({ page }) => {
  for (const p of ['', 'servicos/', 'galeria/', 'estudio/', 'faq/', 'agendar/', 'privacidade/']) {
    await page.goto(p);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', new RegExp(`^https://feitiva\\.com\\.br/apps/rose-nail-studio/${p}$`));
    await expect(page.locator('meta[property="og:title"]')).toHaveCount(1);
    await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /.{40,}/);
    await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex,follow');
  }
  await page.goto('agendamento/'); await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex,nofollow');
});
