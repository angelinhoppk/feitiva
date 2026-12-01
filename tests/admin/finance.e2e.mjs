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
  await page.goto(base + '/admin/#/financeiro?visao=caixa');
  await page.locator('#login-form button').click();
  const action = (name, root = page) => root.locator(`[data-fin-action="${name}"]`);
  const modal = page.locator('#dlg');
  const fill = async (fields) => {
    for (const [name, value] of Object.entries(fields)) await modal.locator(`[name="${name}"]`).fill(value);
    await modal.locator('button[value="ok"]').click();
  };
  await action('opening').click();
  await fill({ amount:'100,00', note:'Abertura QA' });
  await page.locator('main').getByText('Abertura QA').waitFor();
  await page.goto(base + '/admin/#/financeiro?visao=pagar');
  await action('expense').click();
  await modal.locator('[name=category]').selectOption({ index:1 });
  await fill({ description:'Despesa QA', amount:'20,00' });
  const account = page.locator('tr').filter({ hasText:'Despesa QA' });
  await action('payment', account).click();
  await fill({ amount:'30,00', note:'Teste excedente' });
  await modal.locator('.form-error').getByText(/excede/i).waitFor();
  await fill({ amount:'10,00', note:'Pagamento parcial QA' });
  await account.getByText('Parcial', { exact:true }).waitFor();
  await action('history', account).click();
  await modal.getByText('Pagamento parcial QA').waitFor();
  await action('refund', modal).click();
  await modal.locator('h2').getByText(/reembolso/i).waitFor();
  await fill({ amount:'5,00', note:'Reembolso QA' });
  await modal.waitFor({ state:'hidden' });
  await account.getByText(/15,00/).waitFor();
  await page.goto(base + '/admin/#/financeiro');
  await page.locator('main').getByText('Saldo de caixa').waitFor();
  assert.match(await page.locator('main').innerText(), /95,00/);
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height:844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Overflow a ${width}px`);
  }
  const shots = process.env.FEITIVA_SHOTS;
  if (shots) {
    await mkdir(shots, { recursive:true });
    await page.setViewportSize({ width:390, height:844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator('#nav').waitFor({ state:'hidden' });
    await page.screenshot({ path:resolve(shots, 'financeiro-390.png') });
  }

  await page.goto(base + '/admin/#/nova-encomenda');
  const form = page.locator('#manual-order');
  await form.locator('[name=phone]').fill('+55 (11) 90000-1001');
  await form.locator('#find-customer').click();
  await modal.locator('[name=customerId]').selectOption({ index:1 });
  await modal.locator('button[value="ok"]').click();
  await form.locator('#customer-choice').getByText(/Cadastro vinculado/).waitFor();
  const today = businessDay();
  const date = shiftDay(today, 28);
  await form.locator('[name=date]').fill(new Date(date + 'T00:00:00Z').getUTCDay() === 1 ? shiftDay(date, 1) : date);
  await form.locator('[name=quote]').fill('55,00');
  await form.locator('[name=notes]').fill('Encomenda fictícia R1');
  await form.getByRole('button', { name:'Salvar encomenda' }).click();
  await page.waitForURL('**/#/encomendas');
  const order = page.locator('details.order').filter({ hasText:'Encomenda fictícia R1' });
  await order.locator('summary').click();
  const generate = async () => {
    await order.locator('[data-act=rastreio]').click();
    await modal.locator('button[value=ok]').click();
    const key = await modal.getByLabel('Chave', { exact:true }).inputValue();
    assert.match(key, /^[a-f0-9]{48}$/);
    await modal.locator('button[value=ok]').click();
    await modal.getByLabel('Chave', { exact:true }).waitFor({ state:'detached' });
    assert.ok(!(await modal.innerHTML()).includes(key));
    return key;
  };
  assert.notEqual(await generate(), await generate(), 'A segunda geração deve devolver outra chave');
  await page.goto(base + '/admin/#/relatorios');
  await page.getByRole('heading', { name:'Capacidade no período' }).waitFor();
  await page.getByRole('link', { name:'Comparar com período anterior' }).click();
  await page.getByText(/Base anterior de/).waitFor();
  assert.deepEqual(failures, []);
  console.log('Financeiro: abertura, despesa, rejeição de excedente, pagamento, histórico, reembolso, saldo e cinco larguras.');
  console.log('Encomendas: escolha de cliente, criação, duas gerações de chave e remoção da chave da tela.');
  console.log('Relatórios: capacidade e comparação selecionável.');
} finally {
  await browser?.close();
  server.close();
}
