// Local-only settings for the end-to-end run (PostgREST against a local Postgres). Nothing here is a real secret.
import { createHmac } from 'node:crypto';

export const E2E = {
  dbName: 'rn_e2e',
  adminUrl: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5432/postgres',
  jwtSecret: process.env.E2E_JWT_SECRET ?? 'local-e2e-jwt-secret-not-for-production-0123456789',
  restPort: Number(process.env.E2E_REST_PORT ?? 3001),
  webPort: Number(process.env.E2E_WEB_PORT ?? 4174),
  postgrestBin: process.env.POSTGREST_BIN ?? '/home/claude/tools/rnrest/rnrest',
};
E2E.dbUrl = (() => { const u = new URL(E2E.adminUrl); u.pathname = '/' + E2E.dbName; return u.toString(); })();
E2E.restUrl = `http://127.0.0.1:${E2E.restPort}`;

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
export function jwt(claims, secret = E2E.jwtSecret) {
  const head = b64({ alg: 'HS256', typ: 'JWT' }), body = b64({ iat: 1700000000, exp: 4102444800, ...claims });
  return `${head}.${body}.${createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')}`;
}
E2E.anonKey = jwt({ role: 'anon' });
