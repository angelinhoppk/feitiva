import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { unaccent } from '@electric-sql/pglite/contrib/unaccent'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const MIGRACOES = join(import.meta.dirname, '..', 'supabase', 'migrations')

export async function novoBanco(): Promise<PGlite> {
  const db = new PGlite({ extensions: { btree_gist, unaccent, pgcrypto } })
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin;
    create schema auth;
    create schema extensions; -- como no Supabase
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, extensions to anon, authenticated, service_role;
  `)
  for (const f of readdirSync(MIGRACOES).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(join(MIGRACOES, f), 'utf8'))
  }
  return db
}

export async function comoUsuario<T = Record<string, unknown>>(
  db: PGlite,
  role: 'anon' | 'authenticated' | 'service_role',
  uid: string | null,
  sql: string,
  params: unknown[] = [],
) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
    await tx.exec(`set local role ${role}`)
    return tx.query<T>(sql, params)
  })
}
