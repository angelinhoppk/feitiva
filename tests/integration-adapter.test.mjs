import test from 'node:test';
import assert from 'node:assert/strict';
import { createSupabaseAdapter } from '../admin/data/supabase.js';
import { orderMessage, orderMessages, whatsappLink } from '../admin/order-messages.js';

const config = { SUPABASE_URL:'https://local.invalid', SUPABASE_ANON_KEY:'ficticia' };
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });

test('falha na verificação administrativa encerra a sessão provisória', async () => {
  const api = createSupabaseAdapter(config, async (url) => {
    if (url.includes('grant_type=password')) return response({ access_token:'ficticio', expires_in:3600 });
    return response({ message:'serviço indisponível' }, 503);
  });
  await assert.rejects(api.signIn('admin@example.invalid', 'ficticia'), /indisponível/);
  assert.equal(await api.session(), null);
});

test('renovação em andamento não restaura a sessão depois de sair', async () => {
  let beginRefresh, finishRefresh;
  const started = new Promise((resolve) => { beginRefresh = resolve; });
  const pending = new Promise((resolve) => { finishRefresh = resolve; });
  const api = createSupabaseAdapter(config, async (url) => {
    if (url.includes('grant_type=password')) return response({ access_token:'ficticio', expires_in:3600 });
    if (url.includes('is_admin') || url.endsWith('/logout')) return response(true);
    if (url.includes('grant_type=refresh_token')) { beginRefresh(); return pending; }
    return response({ message:'expirado' }, 401);
  });
  await api.signIn('admin@example.invalid', 'ficticia');
  const result = assert.rejects(api.listProducts(), { code:'SESSION_EXPIRED' });
  await started;
  await api.signOut();
  finishRefresh(response({ access_token:'outro-ficticio', expires_in:3600 }));
  await result;
  assert.equal(await api.session(), null);
});

test('modelos de WhatsApp codificam o texto e o acompanhamento usa apenas o código', () => {
  const order = { code:'MR-EXEMPLO', date:'01/12/2026', quote:'R$ 90,00', secret:'ausente-do-link' };
  for (const key of Object.keys(orderMessages)) {
    const message = orderMessage(key, order);
    const url = new URL(whatsappLink('(11) 00000-0000', message));
    assert.equal(url.origin, 'https://wa.me');
    assert.equal(url.pathname, '/5511000000000');
    assert.equal(url.searchParams.get('text'), message);
    assert.match(message, /MR-EXEMPLO/);
    assert.ok(!url.href.includes(order.secret));
  }
  assert.equal(whatsappLink('https://exemplo.invalid', 'mensagem'), null);
  assert.equal(orderMessage('orcamento', { ...order, quote:null }), '');
});

test('consulta de encomendas pede somente campos necessários ao painel', async () => {
  let projection;
  const api = createSupabaseAdapter(config, async (url) => {
    projection = new URL(url).searchParams.get('select');
    return response([]);
  });
  assert.deepEqual(await api.listOrders(), []);
  assert.match(projection, /customer:customers\(name,phone,email\)/);
  assert.match(projection, /items:order_items\(id,product_id,product_name/);
  assert.doesNotMatch(projection, /\*|tracking|idempotency|request_hash/);
});

test('revogação administrativa do servidor elimina a sessão local sem renovar', async () => {
  let requests = 0;
  const api = createSupabaseAdapter(config, async (url) => {
    requests++;
    if (url.includes('grant_type=password')) return response({ access_token:'fixture', expires_in:3600 });
    if (url.includes('is_admin')) return response(true);
    return response({ code:'42501', message:'acesso restrito ao painel' }, 403);
  });
  await api.signIn('admin@example.invalid', 'ficticia');
  await assert.rejects(api.rotateManualTracking('fixture'), { code:'SESSION_EXPIRED', message:'Esta conta perdeu o acesso ao painel.' });
  assert.equal(await api.session(), null);
  assert.equal(requests, 3);
});
