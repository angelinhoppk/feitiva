// Adaptador Supabase do painel com fetch simulado: renovação de sessão e erros não-JSON.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseAdapter, SessionExpiredError } from '../admin/data/supabase.js';
import { createDemoAdapter } from '../admin/data/demo.js';

const res = (status, body, type = 'json') => ({ ok: status < 400, status, text: async () => (type === 'json' ? JSON.stringify(body) : body) });
function fake(routes) {
  const calls = [];
  const f = async (url, opt) => { calls.push({ url, auth: opt.headers.Authorization, body: opt.body }); const h = routes.find((r) => r.match(url, opt)); return h.reply(url, opt, calls); };
  return { f, calls };
}
const login = { access_token: 'A1', refresh_token: 'R1', expires_in: 3600, user: { email: 'admin@exemplo.test' } };
const cfg = { SUPABASE_URL: 'https://dev.exemplo.test', SUPABASE_ANON_KEY: 'anon' };

const costSettings = {
  overhead_monthly_cents: 200000, labor_hour_cents: 3500, units_monthly: 100,
  fixed_fee_cents: 250, pct_fees: 0.08, default_margin: 0.25,
};

test('Supabase atualiza apenas a linha única e rejeita atualizações sem retorno', async () => {
  let updated = [costSettings];
  const { f, calls } = fake([
    { match: (u) => u.includes('grant_type=password'), reply: () => res(200, login) },
    { match: (u) => u.includes('rpc/is_admin'), reply: () => res(200, true) },
    {
      match: (u) => u.endsWith('/cost_settings?id=eq.true'),
      reply: (_, options) => {
        assert.equal(options.method, 'PATCH');
        assert.equal(options.headers.Prefer, 'return=representation');
        assert.equal(options.headers.Authorization, 'Bearer A1');
        assert.deepEqual(JSON.parse(options.body), costSettings);
        return res(200, updated);
      },
    },
  ]);
  const api = createSupabaseAdapter(cfg, f);
  await api.signIn('admin@exemplo.test', 'x');
  await assert.rejects(api.saveSettings({ ...costSettings, pct_fees: 0.75 }), /100%/);
  assert.equal(calls.length, 2);
  await api.saveSettings({ ...costSettings, id: false, updated_at: 'ignored' });
  updated = [];
  await assert.rejects(api.saveSettings(costSettings), /salvar/);
});

test('novas simulações usam os custos salvos e preservam histórico e preço publicado', async () => {
  const api = createDemoAdapter();
  await api.signIn();
  const [product] = await api.listProducts();
  await api.saveSimulation(product.id);
  const history = await api.listSimulations(product.id);
  const previous = await api.getSettings();
  await assert.rejects(api.saveSettings({ ...costSettings, units_monthly: 0 }), /produção/);
  await assert.rejects(api.saveSettings({ ...costSettings, fixed_fee_cents: 1.5 }), /valores em reais/);
  assert.deepEqual(await api.getSettings(), previous);
  await api.saveSettings(costSettings);
  assert.deepEqual(await api.getSettings(), costSettings);
  const { inputs, result } = await api.simulate(product.id);
  assert.equal(inputs.margin, 0.25);
  assert.equal(inputs.pctFees, 0.08);
  assert.equal(result.breakdown.overhead, 20);
  assert.equal(result.breakdown.labor, inputs.laborHours * 35);
  assert.equal(result.breakdown.fixedFees, 2.5);
  assert.deepEqual(await api.listSimulations(product.id), history);
  assert.equal((await api.listProducts())[0].published_price_cents, product.published_price_cents);
});

test('401 com refresh válido: renova uma vez e repete a chamada', async () => {
  let expired = true;
  const { f, calls } = fake([
    { match: (u) => u.includes('grant_type=password'), reply: () => res(200, login) },
    { match: (u) => u.includes('rpc/is_admin'), reply: () => res(200, true) },
    { match: (u) => u.includes('grant_type=refresh_token'), reply: (u, o) => { assert.equal(JSON.parse(o.body).refresh_token, 'R1'); expired = false; return res(200, { ...login, access_token: 'A2', refresh_token: 'R2' }); } },
    { match: (u) => u.includes('/rest/v1/products'), reply: (u, o) => (o.headers.Authorization === 'Bearer A2' && !expired ? res(200, [{ id: 1 }]) : res(401, { message: 'JWT expired' })) },
  ]);
  const api = createSupabaseAdapter(cfg, f);
  await api.signIn('admin@exemplo.test', 'x');
  assert.deepEqual(await api.listProducts(), [{ id: 1 }]);
  assert.equal(calls.filter((c) => c.url.includes('refresh_token')).length, 1);
  assert.deepEqual(await api.session(), { email: 'admin@exemplo.test' });
});

test('refresh recusado: SessionExpiredError claro e sessão encerrada', async () => {
  const { f } = fake([
    { match: (u) => u.includes('grant_type=password'), reply: () => res(200, login) },
    { match: (u) => u.includes('rpc/is_admin'), reply: () => res(200, true) },
    { match: (u) => u.includes('grant_type=refresh_token'), reply: () => res(400, { error_description: 'Invalid Refresh Token' }) },
    { match: (u) => u.includes('rpc/admin_quote_order'), reply: () => res(401, { message: 'JWT expired' }) },
  ]);
  const api = createSupabaseAdapter(cfg, f);
  await api.signIn('a', 'b');
  await assert.rejects(api.quoteOrder('x', 100), (e) => e instanceof SessionExpiredError && e.code === 'SESSION_EXPIRED' && /não foi salva/.test(e.message));
  assert.equal(await api.session(), null);
});

test('token perto de expirar é renovado antes da chamada', async () => {
  const { f, calls } = fake([
    { match: (u) => u.includes('grant_type=password'), reply: () => res(200, { ...login, expires_in: 30 }) },
    { match: (u) => u.includes('rpc/is_admin'), reply: () => res(200, true) },
    { match: (u) => u.includes('grant_type=refresh_token'), reply: () => res(200, { ...login, access_token: 'A2' }) },
    { match: (u) => u.includes('/rest/v1/'), reply: (u, o) => res(200, o.headers.Authorization) },
  ]);
  const api = createSupabaseAdapter(cfg, f);
  await api.signIn('a', 'b');
  assert.equal(await api.listProducts(), 'Bearer A2');
  assert.equal(calls.filter((c) => c.url.includes('refresh_token')).length, 1);
});

test('erro HTTP com corpo HTML (não JSON) vira mensagem legível', async () => {
  const { f } = fake([
    { match: (u) => u.includes('grant_type=password'), reply: () => res(200, login) },
    { match: (u) => u.includes('rpc/is_admin'), reply: () => res(200, true) },
    { match: () => true, reply: () => res(502, '<html><body>Bad Gateway</body></html>', 'html') },
  ]);
  const api = createSupabaseAdapter(cfg, f);
  await api.signIn('a', 'b');
  await assert.rejects(api.listOrders(), /resposta inesperada do servidor \(502\)/);
});

test('login errado não tenta renovar e mostra o motivo', async () => {
  const { f, calls } = fake([{ match: () => true, reply: () => res(400, { error_description: 'Invalid login credentials' }) }]);
  const api = createSupabaseAdapter(cfg, f);
  await assert.rejects(api.signIn('a', 'b'), /Invalid login credentials/);
  assert.equal(calls.length, 1);
});
