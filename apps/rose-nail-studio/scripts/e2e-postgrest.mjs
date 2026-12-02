// PostgREST against the e2e database (anon role, HS256 JWT) behind a tiny /rest/v1 prefix proxy, the path supabase-js expects.
import { spawn } from 'node:child_process';
import http from 'node:http';
import { E2E } from './e2e-env.mjs';

const inner = E2E.restPort + 1;
const p = spawn(E2E.postgrestBin, [], {
  stdio: 'ignore',
  env: { ...process.env, PGRST_DB_URI: E2E.dbUrl, PGRST_DB_SCHEMAS: 'public', PGRST_DB_ANON_ROLE: 'anon', PGRST_JWT_SECRET: E2E.jwtSecret,
    PGRST_SERVER_HOST: '127.0.0.1', PGRST_SERVER_PORT: String(inner), PGRST_DB_MAX_ROWS: '1000' },
});
p.on('exit', (code) => process.exit(code ?? 0));

http.createServer((req, res) => {
  if (req.url === '/' ) { res.writeHead(200); return res.end('ok'); }
  const path = req.url.replace(/^\/rest\/v1/, '') || '/';
  const up = http.request({ host: '127.0.0.1', port: inner, path, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${inner}` } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(up);
}).listen(E2E.restPort, '127.0.0.1');
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { p.kill(s); process.exit(0); });
