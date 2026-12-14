// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, expect, test } from 'vitest'
import { comoUsuario, novoBanco } from '../../tests/db'

let db: PGlite
let paciente: string

beforeEach(async () => {
  db = await novoBanco()
  const r = await db.query<{ id: string }>(
    `insert into clara.pacientes (nome, cpf) values ('Ana', '52998224725') returning id`,
  )
  paciente = r.rows[0].id
})

const consulta = (inicio: string, fim: string, status = 'agendado') =>
  db.query(
    `insert into clara.consultas (paciente_id, procedimento, inicio, fim, status)
     values ($1, 'limpeza', $2, $3, $4)`,
    [paciente, inicio, fim, status],
  )

const sqlstate = (p: Promise<unknown>) => p.then(() => null, (e) => e.code)

test('exclusao_impede_sobreposicao', async () => {
  await consulta('2026-12-10 09:00-03', '2026-12-10 10:00-03')
  expect(await sqlstate(consulta('2026-12-10 09:30-03', '2026-12-10 10:30-03'))).toBe('23P01')
})

test('cancelada_no_mesmo_horario_passa', async () => {
  await consulta('2026-12-10 09:00-03', '2026-12-10 10:00-03')
  expect(
    await sqlstate(consulta('2026-12-10 09:00-03', '2026-12-10 10:00-03', 'cancelado')),
  ).toBeNull()
})

test('anon_nao_le_pacientes', async () => {
  expect(await sqlstate(comoUsuario(db, 'anon', null, 'select count(*) from clara.pacientes'))).toBe(
    '42501',
  )
})

test('outro_login_nao_le_clara', async () => {
  const clara = '00000000-0000-0000-0000-00000000000a'
  const navalha = '00000000-0000-0000-0000-00000000000b'
  await db.query(`insert into auth.users (id) values ($1), ($2)`, [clara, navalha])
  await db.query(`insert into clara.usuarios_painel (user_id) values ($1)`, [clara])

  const sel = 'select count(*)::int as n from clara.pacientes'
  const outro = await comoUsuario<{ n: number }>(db, 'authenticated', navalha, sel)
  expect(outro.rows[0].n).toBe(0)
  const dono = await comoUsuario<{ n: number }>(db, 'authenticated', clara, sel)
  expect(dono.rows[0].n).toBe(1)
})

test('dois_pedidos_abertos_do_mesmo_paciente_falham', async () => {
  const pedido = () =>
    db.query(
      `insert into clara.pedidos (paciente_id, tratamento, dia, periodo, chave_idempotencia)
       values ($1, 'limpeza', '2026-12-10', 'manha', gen_random_uuid())`,
      [paciente],
    )
  await pedido()
  expect(await sqlstate(pedido())).toBe('23505')
})

test('feriados_semeados_de_datas_ts', async () => {
  const { FERIADOS } = await import('../../src/lib/datas')
  const r = await db.query<{ dia: string; nome: string }>(
    `select to_char(dia, 'YYYY-MM-DD') as dia, nome from clara.feriados order by dia`,
  )
  expect(Object.fromEntries(r.rows.map((x) => [x.dia, x.nome]))).toEqual(FERIADOS)
})

test('outro_login_nao_trunca_clara', async () => {
  const navalha = '00000000-0000-0000-0000-00000000000b'
  await db.query(`insert into auth.users (id) values ($1)`, [navalha])
  expect(
    await sqlstate(comoUsuario(db, 'authenticated', navalha, 'truncate clara.pacientes cascade')),
  ).toBe('42501')
})

test('extensoes_no_schema_extensions', async () => {
  const r = await db.query<{ extname: string; nspname: string }>(
    `select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace
     where e.extname in ('btree_gist', 'unaccent') order by 1`,
  )
  expect(r.rows).toEqual([
    { extname: 'btree_gist', nspname: 'extensions' },
    { extname: 'unaccent', nspname: 'extensions' },
  ])
})
