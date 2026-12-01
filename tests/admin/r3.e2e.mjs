// Execute na raiz com Playwright disponível: node tests/admin/finance.e2e.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, resolve, sep } from 'node:path';
import { once } from 'node:events';
import { businessDay, shiftDay } from '../../admin/reporting.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = process.cwd();
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8' };
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = resolve(root, '.' + pathname + (pathname.endsWith('/') ? 'index.html' : ''));
  try {
    if (!file.startsWith(root + sep)) throw new Error('Caminho inválido.');
    const contents = await readFile(file);
    res.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream' });
    res.end(contents);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  const base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || chromium.executablePath() });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion:'reduce' });
  page.setDefaultTimeout(6000);
  const failures = [];
  page.on('pageerror', (error) => failures.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('ERR_BLOCKED_BY_CLIENT')) failures.push(message.text());
  });
  page.on('response', (response) => {
    if (response.url().startsWith(base) && !response.ok()) failures.push(response.status() + ' ' + response.url());
  });
  await page.route((url) => url.origin !== base, (route) => route.abort('blockedbyclient'));
  await page.goto(base + '/admin/#/clientes');
  await page.locator('#login-form button').click();
  const modal = page.locator('#dlg');
  // fatores de produção
  await page.goto(base + '/admin/#/opcoes');
  const row = page.locator('tr').filter({ hasText: 'Tamanho grande' }).first();
  await row.locator('[name=factor]').fill('0');
  await row.locator('[data-save]').click();
  await page.locator('#toast').getByText(/Fator entre/).waitFor();
  await row.locator('[name=factor]').fill('1,5');
  await row.locator('[name=review]').check();
  await row.locator('[data-save]').click();
  await page.locator('#toast').getByText('Fator de produção salvo.').waitFor();
  const saved = page.locator('tr').filter({ hasText: 'Tamanho grande' }).first();
  assert.equal(await saved.locator('[name=factor]').inputValue(), '1,5');
  assert.equal(await saved.locator('[name=review]').isChecked(), true);
  // clientes: busca, unificação e anonimização
  await page.goto(base + '/admin/#/clientes');
  await page.locator('#cli-search [name=q]').fill('Cliente Demonstração');
  await page.locator('#cli-search button').click();
  await page.locator('main').getByText('Cliente Demonstração 8').waitFor();
  const boxes = page.locator('[data-pick]:not([disabled])');
  assert.ok(await boxes.count() >= 3);
  await boxes.nth(0).check(); await boxes.nth(1).check();
  await page.locator('#cli-merge').click();
  await modal.locator('button[value="ok"]').click();
  assert.equal(await modal.evaluate((d) => d.open), true, 'motivo vazio não fecha o diálogo');
  await modal.locator('[name=why]').fill('mesma pessoa');
  await modal.locator('button[value="ok"]').click();
  await page.locator('#toast').getByText('Cadastros unificados.').waitFor();
  await page.locator('main .badge.off').getByText('unificado').first().waitFor();
  const delivered = page.locator('tr').filter({ hasText: 'Cliente Demonstração 8' });
  await delivered.locator('[data-anon]').click();
  await modal.locator('[name=why]').fill('pedido do titular');
  await modal.locator('button[value="ok"]').click();
  await page.locator('#toast').getByText('Cliente anonimizado.').waitFor();
  const open = page.locator('tr').filter({ hasText: 'Cliente Demonstração 1' }).filter({ hasText: 'em andamento' }).first();
  await open.locator('[data-anon]').click();
  await modal.locator('[name=why]').fill('teste bloqueio');
  await modal.locator('button[value="ok"]').click();
  await page.locator('#toast').getByText(/em andamento/).waitFor();
  // retenção e prontidão
  await page.goto(base + '/admin/#/retencao?meses=3');
  await page.locator('#ret-form [name=m]').waitFor();
  assert.equal(await page.locator('#ret-form [name=m]').inputValue(), '6');
  await page.goto(base + '/admin/#/prontidao');
  await page.locator('main').getByText(/Nenhuma encomenda em aberto/).waitFor();
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of ['clientes', 'opcoes', 'prontidao', 'retencao']) {
      await page.goto(base + '/admin/#/' + view); await page.locator('main h1').waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${view} sem rolagem horizontal em ${width}px`);
    }
  }
  assert.deepEqual(failures, []);
  console.log('R3: fatores de produção (validação e salvamento), busca, unificação, anonimização (e bloqueio), retenção, prontidão e 3 larguras.');
} finally {
  await browser?.close();
  server.close();
}
