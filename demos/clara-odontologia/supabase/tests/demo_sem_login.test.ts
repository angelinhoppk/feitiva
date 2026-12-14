// @vitest-environment node
import { readFileSync } from 'node:fs'
import { beforeEach, expect, test } from 'vitest'
import type { PGlite } from '@electric-sql/pglite'
import { comoUsuario, novoBanco } from '../../tests/db'

let db: PGlite
beforeEach(async () => {
  db = await novoBanco()
  await db.exec(readFileSync(new URL('../demo/demo_sem_login.sql', import.meta.url), 'utf8'))
  await db.exec('select clara.resetar_demo()')
})

const codigo = (p: Promise<unknown>) => p.then(() => null, (e) => e.code)

test('anon_le_e_busca_pacientes_na_demo', async () => {
  const r = await comoUsuario(db, 'anon', null, 'select count(*)::int n from clara.pacientes')
  expect((r as { rows: { n: number }[] }).rows[0].n).toBe(14)
  const b = await comoUsuario(db, 'anon', null, `select nome from clara.buscar_pacientes('joao')`)
  expect((b as { rows: unknown[] }).rows.length).toBe(1)
})

test('anon_continua_sem_usuarios_painel_criar_pedido_e_reset', async () => {
  expect(await codigo(comoUsuario(db, 'anon', null, 'select * from clara.usuarios_painel'))).toBe('42501')
  expect(await codigo(comoUsuario(db, 'anon', null, 'select clara.resetar_demo()'))).toBe('42501')
  expect(await codigo(comoUsuario(db, 'anon', null,
    `select clara.criar_pedido('a','b','c','d','e',current_date,'manha',gen_random_uuid(),null,'{}')`))).toBe('42501')
  expect(await codigo(comoUsuario(db, 'anon', null, 'truncate clara.pacientes cascade'))).toBe('42501')
})
