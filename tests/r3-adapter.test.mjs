// FEI-002-R3: contratos do adaptador Supabase com as novas RPCs (fetch simulado; o comportamento real está nas suítes SQL 90–94).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseAdapter } from '../admin/data/supabase.js';

const config = { SUPABASE_URL:'https://local.invalid', SUPABASE_ANON_KEY:'ficticia' };
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
async function adapter(handler) {
  const calls = [];
  const api = createSupabaseAdapter(config, async (url, opt) => {
    calls.push({ url, body: opt.body ? JSON.parse(opt.body) : null });
    if (url.includes('grant_type=password')) return response({ access_token:'t', refresh_token:'r', expires_in:3600 });
    if (url.includes('rpc/is_admin')) return response(true);
    return handler(url, opt);
  });
  await api.signIn('admin@example.invalid', 'x');
  return { api, calls };
}

test('A-12: lista de encomendas limitada a abertas ou recentes, com teto', async () => {
  const { api, calls } = await adapter(() => response([]));
  await api.listOrders();
  const url = decodeURIComponent(calls.at(-1).url);
  assert.match(url, /or=\(status\.in\.\(solicitado,orcado,confirmado,em_producao,pronto\),event_date\.gte\.\d{4}-\d{2}-\d{2}\)/);
  assert.match(url, /limit=1000/);
  assert.match(url, /review_reason/);
});

test('A-03: bloqueio de estoque vira erro tipado e a exceção envia o motivo', async () => {
  const { api, calls } = await adapter((url, opt) => {
    const body = JSON.parse(opt.body);
    return response(body.shortage_reason ? { shortages: 2 } : { error:'Estoque elegível insuficiente para Ovos' });
  });
  await assert.rejects(api.setOrderStatus('o1', 'confirmado'), { code:'STOCK_BLOCKED' });
  assert.equal(calls.at(-1).body.shortage_reason, null);
  await api.setOrderStatus('o1', 'confirmado', 'fornecedor amanhã');
  assert.deepEqual(calls.at(-1).body, { oid:'o1', next_status:'confirmado', shortage_reason:'fornecedor amanhã' });
});

test('A-06 / A-04 / A-05: nomes de parâmetros das RPCs novas', async () => {
  const { api, calls } = await adapter(() => response({}));
  await api.requoteOrder('o1', 9000, 'motivo');
  assert.ok(calls.at(-1).url.endsWith('rpc/admin_requote_order'));
  assert.deepEqual(calls.at(-1).body, { oid:'o1', total_cents:9000, reason:'motivo' });
  await api.applyIngredientCost('i1', 'average', 'reajuste');
  assert.deepEqual(calls.at(-1).body, { ingredient:'i1', source:'average', reason:'reajuste' });
  await api.mergeCustomers('a', 'b', 'mesma pessoa');
  assert.deepEqual(calls.at(-1).body, { keep_id:'a', merge_id:'b', reason:'mesma pessoa' });
  await api.financeCommand('deposit', { orderId:'o1' }, 'k1');
  assert.deepEqual(calls.at(-1).body, { command:'deposit', payload:{ orderId:'o1' }, request_id:'k1' });
});

test('A-01: limite por cliente chega à interface como mensagem legível', async () => {
  const { api } = await adapter(() => response({ message:'muitas solicitações deste dispositivo; aguarde alguns minutos ou fale com a loja', hint:'rate_limited' }, 400));
  await assert.rejects(api.listProducts(), /muitas solicitações/);
});

test('telas R3: busca de clientes sanitizada, fator de opção por PATCH, anonimização e retenção', async () => {
  const { api, calls } = await adapter((url) => response(url.includes('customers?') ? [{ id:'c1', name:'Ana', phone:'11999990000', orders:[{ event_date:'2026-01-02', status:'entregue' }] }] : null));
  const found = await api.searchCustomers('Ana),or=(id.gt.0');
  const url = decodeURIComponent(calls.at(-1).url);
  assert.match(url, /name=ilike\.\*Anaoridgt0\*/);
  assert.deepEqual(found[0], { id:'c1', name:'Ana', phone:'11999990000', orders:1, lastOrder:'2026-01-02', open:false });
  await api.searchCustomers('(11) 99999-0000');
  assert.match(calls.at(-1).url, /phone=like\.\*11999990000\*/);
  await api.saveOptionFactor('o1', 1.5, true);
  assert.match(calls.at(-1).url, /product_options\?id=eq\.o1$/);
  assert.deepEqual(calls.at(-1).body, { production_factor:1.5, needs_review:true });
  await api.anonymizeCustomer('c1', 'pedido do titular');
  assert.deepEqual(calls.at(-1).body, { customer:'c1', reason:'pedido do titular' });
  await api.privacyCandidates(24);
  assert.deepEqual(calls.at(-1).body, { months:24 });
});

test('MFA: fator verificado exige código; desafio + verificação trocam a sessão por aal2', async () => {
  const calls = [];
  const api = createSupabaseAdapter(config, async (url, opt) => {
    calls.push({ url, auth: opt.headers.Authorization, body: opt.body ? JSON.parse(opt.body) : null });
    if (url.includes('grant_type=password')) return response({ access_token:'aal1', refresh_token:'r', expires_in:3600, user:{ email:'a@x', factors:[{ id:'f1', factor_type:'totp', status:'verified' }] } });
    if (url.endsWith('/factors/f1/challenge')) return response({ id:'ch1' });
    if (url.endsWith('/factors/f1/verify')) return response({ access_token:'aal2', refresh_token:'r2', expires_in:3600 });
    if (url.includes('rpc/is_admin')) return response(opt.headers.Authorization === 'Bearer aal2');
    return response([]);
  });
  await assert.rejects(api.signIn('a@x', 'p'), { code:'MFA_REQUIRED' });
  assert.equal(await api.session(), null, 'sem código não fica sessão');
  assert.ok(!calls.some((c) => c.url.includes('is_admin')), 'sem código nem consulta o banco');
  await assert.rejects(api.signIn('a@x', 'p', '12ab56'), { code:'MFA_REQUIRED' });
  assert.deepEqual(await api.signIn('a@x', 'p', '123456'), { email:'a@x' });
  const verify = calls.find((c) => c.url.endsWith('/verify'));
  assert.deepEqual(verify.body, { challenge_id:'ch1', code:'123456' });
  assert.equal(verify.auth, 'Bearer aal1');
  await api.listProducts();
  assert.equal(calls.at(-1).auth, 'Bearer aal2');
});
