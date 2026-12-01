// Executado por run-connected.ps1 com configuração efêmera na entrada padrão.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const project = process.argv[2];
assert.match(project, /^feitiva-r2-[0-9a-f]{12}$/);
let raw = '';
for await (const chunk of process.stdin) raw += chunk;
let settings;
try { settings = JSON.parse(raw.trim()); }
catch { throw new Error('Formato inesperado na configuração local.'); }
const api = new URL(settings.API_URL);
assert.ok(['127.0.0.1', 'localhost'].includes(api.hostname) && api.protocol === 'http:');
assert.ok(!api.username && !api.password);
const publicKey = settings.PUBLISHABLE_KEY || settings.ANON_KEY;
const privateKey = settings.SECRET_KEY || settings.SERVICE_ROLE_KEY;
assert.ok(publicKey && privateKey, 'O status local não retornou as chaves de integração.');

async function request(path, { token, key = publicKey, body } = {}) {
  const headers = { apikey:key, 'Content-Type':'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const response = await fetch(new URL(path, api), {
    headers, redirect:'error', method:body === undefined ? 'GET' : 'POST',
    body:body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  try { return { status:response.status, data:text ? JSON.parse(text) : null }; }
  catch { throw new Error('O serviço local retornou uma resposta fora do formato JSON.'); }
}

const rpc = (name, body, token) => request('/rest/v1/rpc/' + name, { body, token });
async function identity(label) {
  const email = label + '@example.test';
  const password = randomUUID() + 'Aa1!'; // atende à política de senha do config.toml
  const created = await request('/auth/v1/admin/users', {
    key:privateKey, token:settings.SERVICE_ROLE_KEY, body:{ email, password, email_confirm:true },
  });
  assert.ok(created.status >= 200 && created.status < 300, `Não foi possível criar a identidade sintética (${created.status} ${created.data?.msg ?? created.data?.error_code ?? ''}).`);
  assert.match(created.data.id, /^[a-f0-9-]{36}$/);
  const login = await request('/auth/v1/token?grant_type=password', { body:{ email, password } });
  assert.equal(login.status, 200);
  return { id:created.data.id, ...login.data };
}

const admin = await identity('admin-feitiva');
const member = await identity('comum-feitiva');
execFileSync('docker', ['exec', 'supabase_db_' + project, 'psql', '-U', 'postgres', '-d', 'postgres',
  '-v', 'ON_ERROR_STOP=1', '-c', `insert into public.admin_users (user_id) values ('${admin.id}')`,
], { stdio:'ignore' });
assert.deepEqual(await rpc('is_admin', {}, member.access_token), { status:200, data:false });
assert.deepEqual(await rpc('is_admin', {}, admin.access_token), { status:200, data:true });
const denied = await rpc('admin_sales_summary', { from_day:'2026-12-01', to_day:'2026-12-01' }, member.access_token);
assert.ok([401, 403].includes(denied.status));
const catalog = await rpc('public_catalog', {});
assert.equal(catalog.status, 200);
assert.ok(catalog.data.length > 0 && catalog.data.every((product) => product.slug !== 'bolo-teste-rascunho'));
const availability = await rpc('public_available_dates', { product_slug:catalog.data[0].slug });
assert.equal(availability.status, 200);
assert.ok(availability.data.length > 0);
const refreshed = await request('/auth/v1/token?grant_type=refresh_token', { body:{ refresh_token:admin.refresh_token } });
assert.equal(refreshed.status, 200);
assert.equal((await request('/auth/v1/logout', { token:refreshed.data.access_token, body:{} })).status, 204);
// A-11: cadastro público desativado
const signup = await request('/auth/v1/signup', { body:{ email:'aberto-' + randomUUID() + '@example.test', password:randomUUID() + 'Aa1!' } });
assert.ok(signup.status >= 400, 'O cadastro público deveria estar desativado.');
// A-01: limite por cliente aplicado na RPC chamada diretamente pelo PostgREST (cabeçalho do gateway)
let limited = null;
for (let i = 0; i < 60 && !limited; i++) {
  const r = await rpc('order_status_public', { code:'MR-XXXXXX', token:'segredo_inexistente_00000000' });
  if (r.status >= 400) limited = r;
}
assert.ok(limited && /muitas solicitações/.test(limited.data?.message ?? ''), 'O limite por cliente não atuou via PostgREST.');
console.log('Auth local, renovação, logout, papéis administrativos, catálogo, disponibilidade, cadastro fechado e limite por cliente via PostgREST.');
