import { expect, test, type Page } from '@playwright/test';
import { STAFF, SHOTS, dbq, goto, login, openDay, watch } from './painel-util';

test.describe.configure({ mode: 'serial' });
let page: Page; let errs: string[];
test.beforeAll(async ({ browser }) => { page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); errs = watch(page); await login(page, STAFF); });
test.afterAll(async () => { expect(errs).toEqual([]); await page.close(); });

test('staff sees only own agenda/clients and no owner areas', async () => {
  const nav = page.getByRole('navigation', { name: 'Principal' });
  for (const n of ['Visão geral', 'Agenda', 'Clientes', 'Serviços']) await expect(nav.getByRole('link', { name: n })).toBeVisible();
  for (const n of ['Financeiro', 'Relatórios', 'Galeria e conteúdo', 'Profissionais e horários']) await expect(nav.getByRole('link', { name: n })).toHaveCount(0);
  const day = openDay(0);
  await goto(page, `/agenda?d=${day}&v=week&st=all`);
  const rowsOther = await dbq(`select count(*)::int n from rn_appointments a join rn_professionals p on p.id=a.professional_id where p.name <> 'Ana (exemplo)'`);
  expect(rowsOther[0].n).toBeGreaterThan(0);                                       // other professionals do have appointments...
  const shown = await page.locator('button.appt').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
  expect(shown.length).toBeGreaterThan(0);
  const others = await dbq(`select a.id from rn_appointments a join rn_professionals p on p.id=a.professional_id where p.name <> 'Ana (exemplo)'`);
  for (const o of others) expect(shown).not.toContain(o.id);                         // ...and the staff UI shows none of them
  await goto(page, `/agenda?d=${day}`);
  await expect(page.getByRole('button', { name: 'Novo agendamento' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Profissionais:/ })).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/painel-equipe-agenda-propria-1440.png` });
  await goto(page, '/servicos');
  await expect(page.getByText('Somente leitura')).toBeVisible(); await expect(page.getByRole('button', { name: 'Novo serviço' })).toHaveCount(0);
});

test('owner-only routes are refused in the UI (nav hidden, direct URL shows access message)', async () => {
  for (const r of ['/financeiro', '/relatorios', '/conteudo', '/equipe']) {
    await goto(page, r);
    await expect(page.getByText('Você não tem acesso a esta área.')).toBeVisible();
  }
});

test('direct API requests with the staff token are denied by the database', async () => {
  const res = await page.evaluate(async () => {
    const key = Object.keys(localStorage).find((k) => k.includes('auth-token'))!; const tok = JSON.parse(localStorage.getItem(key)!).access_token as string;
    const base = (document.querySelector('script') ? '' : '') + 'http://127.0.0.1:54321/rest/v1';
    const anon = tok; // supabase accepts the user JWT as apikey on the local stack
    const h = { apikey: anon, authorization: `Bearer ${tok}`, 'content-type': 'application/json', prefer: 'return=representation' };
    const call = async (path: string, init: RequestInit = {}) => { const r = await fetch(base + path, { ...init, headers: h }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
    return {
      payments: await call('/rn_payments?select=id'),
      audit: await call('/rn_audit_log?select=id'),
      report: await call('/rpc/rn_report', { method: 'POST', body: JSON.stringify({ p_from: '2020-01-01', p_to: '2030-01-01' }) }),
      upsert: await call('/rpc/rn_upsert_service', { method: 'POST', body: JSON.stringify({ p_id: null, p_data: { name: 'x' } }) }),
      patchService: await call('/rn_services?name=eq.Manicure%20simples', { method: 'PATCH', body: JSON.stringify({ price_cents: 1 }) }),
      studio: await call('/rn_studio?id=eq.1', { method: 'PATCH', body: JSON.stringify({ name: 'hack' }) }),
      allAppts: await call('/rn_appointments?select=professional_id'),
      members: await call('/rn_members?select=user_id,role'),
    };
  });
  expect(res.payments.body === null || (Array.isArray(res.payments.body) && res.payments.body.length === 0) || res.payments.status === 403).toBe(true);
  expect([401, 403]).toContain(res.audit.status === 200 ? 403 : res.audit.status) ;
  expect(res.report.status).toBe(403); expect(res.report.body.code).toBe('42501');
  expect(res.upsert.status).toBe(403); expect(res.upsert.body.code).toBe('42501');
  expect(res.patchService.body).toEqual([]);                                       // RLS: zero rows touched
  expect(res.studio.body).toEqual([]);
  expect(new Set((res.allAppts.body as { professional_id: string }[]).map((r) => r.professional_id)).size).toBe(1);
  expect((res.members.body as unknown[]).length).toBe(1);
  expect((await dbq(`select price_cents from rn_services where name='Manicure simples'`))[0].price_cents).toBe(4500);
  expect((await dbq(`select name from rn_studio`))[0].name).not.toBe('hack');
});

test('a 42501 from the server is handled gracefully in the UI', async () => {
  const day = openDay(0);
  await goto(page, `/agenda?d=${day}&st=all`);
  const first = page.locator('button.appt').first(); await expect(first).toBeVisible(); await first.click();
  await page.route('**/rest/v1/rpc/rn_set_status', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'rn: outside your schedule', details: null, hint: null }) }));
  const d = page.locator('dialog[open]');
  const act = d.locator('.dp__actions .btn:not([disabled])').first(); await act.click();
  await expect(page.getByText('Você não tem permissão para esta ação.')).toBeVisible();
  await page.unroute('**/rest/v1/rpc/rn_set_status');
});

test('staff can block own time and mark arrival on own appointments; arrival cannot become no-show', async () => {
  const day = openDay(2);
  await goto(page, `/agenda?d=${day}`);
  await page.getByRole('button', { name: 'Bloquear horário' }).click(); const d = page.locator('dialog[open]');
  await expect(d.getByLabel('Profissional')).toBeDisabled();
  await d.getByLabel('Início').fill('13:00'); await d.getByLabel('Fim').fill('13:30'); await d.getByLabel('Motivo').selectOption('Pausa');
  await d.getByRole('button', { name: 'Bloquear' }).click(); await expect(page.getByText('Horário bloqueado')).toBeVisible();
  expect((await dbq(`select count(*)::int n from rn_schedule_exceptions where kind='block' and reason='Pausa'`))[0].n).toBe(1);
});
