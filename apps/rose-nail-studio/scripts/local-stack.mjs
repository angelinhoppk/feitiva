// Local stand-in for Supabase (no Docker): Postgres (migrations + seed) + real PostgREST + a tiny auth/storage shim.
// Real RLS is exercised: PostgREST verifies HS256 JWTs signed with LOCAL_JWT_SECRET (role + sub claims) and switches role.
// LOCAL DEV/TEST ONLY. The secret and passwords below are throwaway values; never reuse them anywhere real.
//   node scripts/local-stack.mjs --reset      (drops/creates database rn_dev, applies shim+migrations+seed, starts everything)
// Env: POSTGREST_BIN (default /opt/pgrst/postgrest), PG_ADMIN_URL, STACK_PORT (54321), RN_DEV_OWNER_PASSWORD, RN_DEV_STAFF_PASSWORD.
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { resolve, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.STACK_PORT ?? 54321), REST_PORT = 54322;
const ADMIN = process.env.PG_ADMIN_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres';
const DB = 'rn_dev';
const dbUrl = () => { const u = new URL(ADMIN); u.pathname = '/' + DB; return u.toString(); };
export const LOCAL_JWT_SECRET = 'local-only-secret-not-for-production-0123456789';
const PASS = { 'owner@exemplo.test': process.env.RN_DEV_OWNER_PASSWORD ?? 'local-owner-pass', 'equipe@exemplo.test': process.env.RN_DEV_STAFF_PASSWORD ?? 'local-staff-pass' };
const IDS = { 'owner@exemplo.test': '00000000-0000-4000-8000-0000000000a1', 'equipe@exemplo.test': '00000000-0000-4000-8000-0000000000b2' };
const STORE = resolve(root, '.local/storage');
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export function sign(claims, ttl = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iat: now, exp: now + ttl, aud: 'authenticated', ...claims })}`;
  return `${body}.${crypto.createHmac('sha256', LOCAL_JWT_SECRET).update(body).digest('base64url')}`;
}
function verify(tok) {
  const [h, p, s] = String(tok ?? '').split('.');
  if (!s || crypto.createHmac('sha256', LOCAL_JWT_SECRET).update(`${h}.${p}`).digest('base64url') !== s) return null;
  const c = JSON.parse(Buffer.from(p, 'base64url').toString());
  return c.exp * 1000 > Date.now() ? c : null;
}
export const anonKey = () => sign({ role: 'anon' }, 60 * 60 * 24 * 365);

async function resetDb() {
  const a = new pg.Client({ connectionString: ADMIN }); await a.connect();
  await a.query(`drop database if exists ${DB} with (force)`); await a.query(`create database ${DB}`); await a.end();
  const c = new pg.Client({ connectionString: dbUrl() }); await c.connect();
  const f = (p) => readFileSync(resolve(root, p), 'utf8');
  await c.query(f('tests/db/shim.sql'));
  for (const m of readdirSync(resolve(root, 'supabase/migrations')).filter((x) => x.endsWith('.sql')).sort()) await c.query(f('supabase/migrations/' + m));
  await c.query(f('supabase/seed.sql'));
  for (const [email, id] of Object.entries(IDS)) await c.query('insert into auth.users (id, email) values ($1,$2)', [id, email]);
  await c.query(`insert into rn_members (user_id, role, display_name) values ($1,'owner','Dona (exemplo)'), ($2,'staff','Ana (exemplo)')`, [IDS['owner@exemplo.test'], IDS['equipe@exemplo.test']]);
  await c.query(`update rn_professionals set user_id = $1 where name = 'Ana (exemplo)'`, [IDS['equipe@exemplo.test']]);
  await c.end();
}

const send = (res, code, body, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, no) => { const ch = []; let n = 0; req.on('data', (d) => { n += d.length; if (n > 8e6) { no(new Error('too big')); req.destroy(); } else ch.push(d); }); req.on('end', () => ok(Buffer.concat(ch))); req.on('error', no); });
const userPayload = (email) => ({ id: IDS[email], aud: 'authenticated', role: 'authenticated', email });
function session(email) {
  const refresh = b64({ e: email, x: Date.now() + 7 * 864e5 });
  return { access_token: sign({ role: 'authenticated', sub: IDS[email], email }), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: refresh, user: userPayload(email) };
}

async function isOwner(sub) {
  const c = new pg.Client({ connectionString: dbUrl() }); await c.connect();
  try {
    await c.query('begin'); await c.query('set local role authenticated');
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role: 'authenticated', sub })]);
    return (await c.query('select rn_is_owner() o')).rows[0].o === true;
  } finally { await c.end().catch(() => {}); }
}

async function storage(req, res, path, url) {
  const m = path.match(/^\/storage\/v1\/object\/(?:public\/)?rn-gallery\/(.+)$/);
  if (req.method === 'GET' && m) {
    const f = resolve(STORE, decodeURIComponent(m[1]));
    if (!f.startsWith(STORE) || !existsSync(f)) return send(res, 404, { error: 'not_found' });
    res.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'cache-control': 'public, max-age=60' }); return res.end(readFileSync(f));
  }
  const claims = verify((req.headers.authorization ?? '').replace(/^Bearer /, ''));
  if (!claims?.sub || claims.role !== 'authenticated' || !(await isOwner(claims.sub)))
    return send(res, 403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' });
  if ((req.method === 'POST' || req.method === 'PUT') && m) {
    const raw = await readBody(req).catch(() => null);
    if (!raw) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    // supabase-js sends multipart/form-data (file part) for Blob/File bodies, or the raw body with its own content-type
    let type = String(req.headers['content-type'] ?? '').split(';')[0], body = raw;
    const bm = String(req.headers['content-type'] ?? '').match(/boundary=(.+)$/);
    if (bm) {                                                      // pick the part that carries the file (it has a filename)
      const sep = Buffer.from('--' + bm[1]); type = ''; body = Buffer.alloc(0);
      for (let at = raw.indexOf(sep); at >= 0;) {
        const hdrEnd = raw.indexOf('\r\n\r\n', at), next = raw.indexOf(sep, hdrEnd); if (hdrEnd < 0 || next < 0) break;
        const hdr = raw.subarray(at, hdrEnd).toString();
        if (/filename=/i.test(hdr)) { type = (hdr.match(/content-type:\s*([^\r\n;]+)/i)?.[1] ?? '').trim(); body = raw.subarray(hdrEnd + 4, next - 2); break; }
        at = next;
      }
    }
    if (!Object.values(MIME).includes(type)) return send(res, 415, { statusCode: '415', error: 'invalid_mime_type', message: 'mime type ' + type + ' is not supported' });
    if (body.length > 5242880) return send(res, 413, { statusCode: '413', error: 'Payload too large', message: 'The object exceeded the maximum allowed size' });
    const f = resolve(STORE, decodeURIComponent(m[1]));
    if (!f.startsWith(STORE)) return send(res, 400, { error: 'bad path' });
    mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body);
    return send(res, 200, { Key: 'rn-gallery/' + m[1], Id: crypto.randomUUID() });
  }
  if (req.method === 'DELETE' && /\/object\/rn-gallery\/?$/.test(path)) {
    const { prefixes = [] } = JSON.parse((await readBody(req)).toString() || '{}');
    for (const p of prefixes) { const f = resolve(STORE, p); if (f.startsWith(STORE)) rmSync(f, { force: true }); }
    return send(res, 200, prefixes.map((name) => ({ name })));
  }
  send(res, 404, { error: 'not_found' });
}

export async function startStack({ reset = true } = {}) {
  if (reset) { await resetDb(); rmSync(STORE, { recursive: true, force: true }); }
  const rest = spawn(process.env.POSTGREST_BIN ?? '/opt/pgrst/postgrest', [], {
    stdio: ['ignore', 'inherit', 'inherit'],
    env: { ...process.env, PGRST_DB_URI: dbUrl(), PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: LOCAL_JWT_SECRET,
      PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(REST_PORT), PGRST_DB_POOL: '5', PGRST_LOG_LEVEL: 'warn' } });
  const server = http.createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': req.headers.origin ?? '*', 'access-control-allow-headers': req.headers['access-control-request-headers'] ?? '*',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS', 'access-control-expose-headers': 'content-range', 'access-control-max-age': '600' };
    try {
      const url = new URL(req.url, 'http://x'); const path = url.pathname;
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      const orig = res.writeHead.bind(res); res.writeHead = (c, h) => orig(c, { ...(h ?? {}), ...cors });
      if (path === '/health') return send(res, 200, { ok: true });
      if (path === '/auth/v1/token') {
        const b = JSON.parse((await readBody(req)).toString() || '{}'); const g = url.searchParams.get('grant_type');
        if (g === 'password') {
          const ok = b.email in PASS && b.password === PASS[b.email];
          return ok ? send(res, 200, session(b.email)) : send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 400, msg: 'Invalid login credentials' });
        }
        if (g === 'refresh_token') {
          try { const r = JSON.parse(Buffer.from(String(b.refresh_token), 'base64url').toString()); if (r.x > Date.now() && r.e in PASS) return send(res, 200, session(r.e)); } catch {}
          return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token', code: 400 });
        }
      }
      if (path === '/auth/v1/user') {
        const c = verify((req.headers.authorization ?? '').replace(/^Bearer /, ''));
        return c?.email ? send(res, 200, userPayload(c.email)) : send(res, 401, { code: 401, msg: 'invalid JWT' });
      }
      if (path === '/auth/v1/logout') return send(res, 204);
      if (path.startsWith('/storage/v1/')) return await storage(req, res, path, url);
      if (path.startsWith('/rest/v1/')) {
        const body = ['GET', 'HEAD'].includes(req.method) ? undefined : await readBody(req);
        const headers = { ...req.headers }; delete headers.host; delete headers['content-length']; delete headers.connection;
        const up = http.request({ host: '127.0.0.1', port: REST_PORT, path: path.slice('/rest/v1'.length) + url.search, method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
        up.on('error', () => send(res, 502, { message: 'postgrest down' }));
        return up.end(body);
      }
      send(res, 404, { error: 'not_found' });
    } catch (e) { send(res, 500, { error: 'stack_error', message: String(e.message) }); }
  });
  await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
  const close = () => { rest.kill(); server.close(); };
  process.on('SIGTERM', () => { close(); process.exit(0); }); process.on('SIGINT', () => { close(); process.exit(0); });
  return { url: `http://127.0.0.1:${PORT}`, close };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--print-anon-key')) { process.stdout.write(anonKey()); process.exit(0); }
  const s = await startStack({ reset: process.argv.includes('--reset') });
  console.log(`local stack on ${s.url} (db ${DB}); users owner@exemplo.test / equipe@exemplo.test; anon key: ${anonKey()}`);
}
