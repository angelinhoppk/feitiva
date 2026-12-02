import { test, expect, type Page } from '@playwright/test';
import pg from 'pg';
import { expectNoHScroll, watch } from './helpers';
// @ts-ignore plain .mjs shared with the e2e scripts
import { E2E } from '../../scripts/e2e-env.mjs';

const db = async <T = any>(q: string, p: unknown[] = []) => { const c = new pg.Client({ connectionString: E2E.dbUrl }); await c.connect(); try { return (await c.query(q, p)).rows as T[]; } finally { await c.end(); } };
let phoneSeq = 0;
const phone = () => `(11) 9${String(Date.now()).slice(-4)}-${String(1000 + ++phoneSeq)}`;
const digits = (p: string) => '+55' + p.replace(/\D/g, '');

async function toReview(page: Page, o: { service: string; pro: string; addon?: string; name?: string; phone: string; farDay?: boolean }) {
  await page.goto('agendar/');
  await page.locator('.tabs .chip', { hasText: /Mãos|Pés|Alongamentos|Nail art/ }).first().waitFor();
  const cats = ['Mãos', 'Pés', 'Alongamentos', 'Nail art'];
  for (const c of cats) { await page.locator('.tabs .chip', { hasText: new RegExp(`^${c}$`) }).click(); if (await page.locator('label.opt', { hasText: o.service }).count()) break; }
  await page.locator('label.opt', { hasText: o.service }).first().click();
  if (o.addon) await page.getByLabel(new RegExp(o.addon)).check();
  await page.getByRole('button', { name: /Continuar/ }).click();
  await expect(page.getByRole('heading', { name: 'Com quem você quer agendar?' })).toBeVisible();
  await page.locator('label.opt', { hasText: o.pro }).first().click();
  await expect(page.getByRole('button', { name: 'Ver horários' })).toBeEnabled();
  await page.getByRole('button', { name: 'Ver horários' }).click();
  await expect(page.getByRole('heading', { name: 'Quando fica bom?' })).toBeVisible();
  if (o.farDay) await page.locator('.day:not([disabled])').last().click();
  await page.locator('.slots .chip').first().click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByLabel('Nome', { exact: true }).fill(o.name ?? 'Cliente Teste E2E');
  await page.getByRole('textbox', { name: 'WhatsApp' }).fill(o.phone);
  await page.getByLabel(/Concordo/).check();
  await page.getByRole('button', { name: 'Revisar' }).click();
  await expect(page.getByRole('heading', { name: 'Confere se está tudo certo' })).toBeVisible();
}

test('customer books once (390px): confirmation reflects the persisted status, one row in the database', async ({ page }) => {
  const problems = watch(page); const ph = phone();
  await page.setViewportSize({ width: 390, height: 844 });
  await toReview(page, { service: 'Manicure clássica', pro: 'Qualquer profissional', phone: ph });
  await expectNoHScroll(page);
  await page.screenshot({ path: 'test-results/screenshots/agendar-passo5-390.png', fullPage: true });
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(page.getByRole('heading', { name: 'Agendamento confirmado' })).toBeVisible();
  await expect(page.getByText('Nenhum pagamento foi cobrado.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Gerenciar agendamento' })).toHaveAttribute('href', /agendamento\/#t=/);
  await page.screenshot({ path: 'test-results/screenshots/agendar-confirmado-390.png', fullPage: true });
  const rows = await db(`select a.status, a.any_professional, a.is_sample, a.quoted_price_cents from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ status: 'confirmed', any_professional: true, is_sample: false, quoted_price_cents: 5000 });
  expect(problems).toEqual([]);
});

test('"a partir de" is explicit in review and confirmation; add-ons travel in the note', async ({ page }) => {
  const ph = phone();
  await toReview(page, { service: 'Alongamento em fibra de vidro', pro: 'Ana', addon: 'Spray secante', phone: ph });
  await expect(page.getByText('Total estimado a partir de R$ 228')).toBeVisible();
  await expect(page.getByText('Valor a partir de — o valor final é combinado no atendimento.')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(page.getByRole('heading', { name: 'Agendamento confirmado' })).toBeVisible();
  await expect(page.getByText('Valor a partir de R$ 220 — o valor final é combinado no atendimento.')).toBeVisible();
  const r = await db(`select a.customer_note, a.price_is_from from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]);
  expect(r[0].price_is_from).toBe(true); expect(r[0].customer_note).toContain('Spray secante');
});

test('validation summary focuses and lists the fields; entered data stays', async ({ page }) => {
  await page.goto('agendar/?servico=' + (await db<{ id: string }>(`select id from rn_services where name = 'Manicure clássica'`))[0].id);
  await page.locator('label.opt', { hasText: 'Qualquer profissional' }).click();
  await page.getByRole('button', { name: 'Ver horários' }).click();
  await page.locator('.slots .chip').first().click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await page.getByRole('textbox', { name: 'WhatsApp' }).fill('123');
  await page.getByRole('button', { name: 'Revisar' }).click();
  const sum = page.locator('#err-sum'); await expect(sum).toBeFocused();
  await expect(sum).toContainText('Confira 3 campos');
  await expect(page.getByRole('textbox', { name: 'WhatsApp' })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('textbox', { name: 'WhatsApp' })).toHaveValue('(12) 3');
});

test('slot taken: alternatives are offered and the entered data is kept', async ({ page, request }) => {
  const ph = phone();
  await toReview(page, { service: 'Manicure clássica', pro: 'Ana', name: 'Maria Preservada', phone: ph });
  const st = await page.evaluate(() => JSON.parse(sessionStorage.getItem('rn_booking_v1')!));
  const svc = st.serviceId as string, ana = (await db<{ id: string }>(`select id from rn_professionals where name like 'Ana%'`))[0].id;
  // someone else takes the slot first (real RPC over PostgREST)
  const r = await request.post(`${E2E.restUrl}/rest/v1/rpc/rn_create_booking`, { headers: { apikey: E2E.anonKey, authorization: `Bearer ${E2E.anonKey}` },
    data: { p_idempotency_key: crypto.randomUUID(), p_service: svc, p_professional: ana, p_start: st.slot.start, p_name: 'Outra Pessoa', p_phone: phone(), p_email: null, p_note: null, p_honeypot: null } });
  expect((await r.json()).status).toBeTruthy();
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  const banner = page.locator('#alt-banner');
  await expect(banner).toContainText('Esse horário acabou de ser reservado.'); await expect(banner).toBeFocused();
  await expect(banner).toContainText('Seus dados e serviços continuam salvos.');
  await page.screenshot({ path: 'test-results/screenshots/agendar-horario-indisponivel-390.png', fullPage: true });
  await banner.locator('[data-alt]').first().click();
  await expect(page.getByRole('heading', { name: 'Confere se está tudo certo' })).toBeVisible();
  await expect(page.getByText('Maria Preservada')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(page.getByRole('heading', { name: 'Agendamento confirmado' })).toBeVisible();
  const rows = await db(`select start_at from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]);
  expect(rows).toHaveLength(1); expect(new Date(rows[0].start_at).toISOString()).not.toBe(st.slot.start);
  const overlaps = await db(`select count(*)::int n from rn_appointments a where a.professional_id = $1 and a.start_at = $2 and a.status in ('pending','confirmed')`, [ana, st.slot.start]);
  expect(overlaps[0].n).toBe(1);
});

test('network error after the server committed: retry reuses the idempotency key and creates no duplicate', async ({ page }) => {
  const ph = phone(); let calls = 0; const keys: string[] = [];
  await page.route('**/rpc/rn_create_booking', async (route) => {
    keys.push(JSON.parse(route.request().postData() ?? '{}').p_idempotency_key);
    if (++calls === 1) { await route.fetch(); await route.abort('failed'); } else await route.continue();
  });
  await toReview(page, { service: 'Esmaltação express', pro: 'Qualquer profissional', phone: ph });
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await expect(page.locator('#net')).toContainText('Seu pedido não foi duplicado.');
  await page.screenshot({ path: 'test-results/screenshots/agendar-erro-rede-390.png', fullPage: true });
  await page.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(page.getByRole('heading', { name: 'Agendamento confirmado' })).toBeVisible();
  expect(calls).toBe(2); expect(keys[0]).toBe(keys[1]);
  expect(await db(`select 1 from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)])).toHaveLength(1);
});

test('manual approval mode shows "Solicitação recebida" (never "confirmado")', async ({ page }) => {
  await db(`update rn_studio set approval_mode = 'manual' where id = 1`);
  try {
    const ph = phone();
    await toReview(page, { service: 'Pedicure express', pro: 'Qualquer profissional', phone: ph });
    await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
    await expect(page.getByRole('heading', { name: 'Solicitação recebida' })).toBeVisible();
    await expect(page.locator('main .status')).toHaveText(/Agendado \(aguardando\)/);
    await expect(page.getByRole('heading', { name: /confirmado/i })).toHaveCount(0);
    await page.screenshot({ path: 'test-results/screenshots/agendar-solicitacao-recebida-390.png', fullPage: true });
    expect((await db(`select a.status from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]))[0].status).toBe('pending');
  } finally { await db(`update rn_studio set approval_mode = 'auto' where id = 1`); }
});

test('manage page by private link: reschedule then cancel; wrong token finds nothing', async ({ page }) => {
  const ph = phone();
  await toReview(page, { service: 'Manicure completa', pro: 'Qualquer profissional', phone: ph, farDay: true });
  await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
  await page.getByRole('link', { name: 'Gerenciar agendamento' }).click();
  await expect(page.getByRole('heading', { name: 'Agendamento confirmado' })).toBeVisible();
  const before = (await db(`select a.start_at from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]))[0].start_at;
  await page.getByRole('button', { name: 'Remarcar' }).click();
  await page.locator('#resched .day:not([disabled])').last().click();
  await page.locator('#resched .slots .chip').last().click();
  await page.getByRole('button', { name: 'Confirmar novo horário' }).click();
  await expect(page.getByText('Horário remarcado.')).toBeVisible();
  const after = (await db(`select a.start_at from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]))[0].start_at;
  expect(new Date(after).getTime()).not.toBe(new Date(before).getTime());
  await page.getByRole('button', { name: 'Cancelar agendamento' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar agendamento' }).click();
  await expect(page.getByRole('heading', { name: 'Agendamento cancelado' })).toBeVisible();
  expect((await db(`select a.status from rn_appointments a join rn_customers c on c.id = a.customer_id where c.phone_e164 = $1`, [digits(ph)]))[0].status).toBe('canceled');
  await page.screenshot({ path: 'test-results/screenshots/agendamento-gerenciar-390.png', fullPage: true });
  await page.goto('agendamento/#t=' + 'x'.repeat(43));
  await expect(page.getByRole('heading', { name: 'Agendamento não encontrado' })).toBeVisible();
});
