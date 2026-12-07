// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, expect, test } from 'vitest'
import { comoUsuario, novoBanco } from '../../tests/db'

let db: PGlite
let pedido: string
const PAINEL = '00000000-0000-0000-0000-000000000001'
const OUTRO = '00000000-0000-0000-0000-000000000002'

beforeEach(async () => {
  db = await novoBanco()
  await db.exec(`
    insert into auth.users values ('${PAINEL}'), ('${OUTRO}');
    insert into clara.usuarios_painel values ('${PAINEL}');
  `)
  const p = await db.query<{ id: string }>(`
    with pa as (insert into clara.pacientes (nome, cpf, telefone) values ('Ana', '52998224725', '5511987654321') returning id)
    insert into clara.pedidos (paciente_id, tratamento, dia, periodo, chave_idempotencia)
    select id, 'Limpeza', '2026-12-08', 'manha', gen_random_uuid() from pa returning id`)
  pedido = p.rows[0].id
})

type Res = { ok: boolean; motivo?: string; consulta_id?: string; telefone?: string; nome?: string }

const confirmar = async (id: string, ini = '2026-12-08 09:00-03', fim = '2026-12-08 10:00-03', uid = PAINEL) =>
  (await comoUsuario<{ r: Res }>(db, 'authenticated', uid,
    `select clara.confirmar_pedido($1::uuid, $2::timestamptz, $3::timestamptz) as r`, [id, ini, fim])).rows[0].r

const remarcar = async (id: string, ini: string, fim: string) =>
  (await comoUsuario<{ r: Res }>(db, 'authenticated', PAINEL,
    `select clara.remarcar_consulta($1::uuid, $2::timestamptz, $3::timestamptz) as r`, [id, ini, fim])).rows[0].r

test('confirma_cria_consulta_e_marca_pedido', async () => {
  const r = await confirmar(pedido)
  expect(r).toMatchObject({ ok: true, telefone: '5511987654321', nome: 'Ana' })
  const c = await db.query(`select pedido_id, procedimento, status, whatsapp_enviado_em is not null as enviado from clara.consultas`)
  expect(c.rows).toEqual([{ pedido_id: pedido, procedimento: 'Limpeza', status: 'confirmado', enviado: true }])
  const p = await db.query(`select status from clara.pedidos`)
  expect(p.rows).toEqual([{ status: 'confirmado' }])
})

test('confirmar_duas_vezes_responde_ja_confirmado', async () => {
  expect((await confirmar(pedido)).ok).toBe(true)
  expect(await confirmar(pedido, '2026-12-08 11:00-03', '2026-12-08 12:00-03')).toEqual({ ok: false, motivo: 'ja_confirmado' })
  const n = await db.query<{ n: number }>(`select count(*)::int as n from clara.consultas`)
  expect(n.rows[0].n).toBe(1)
})

test('conflito_nao_altera_nada', async () => {
  await db.query(`insert into clara.consultas (paciente_id, procedimento, inicio, fim)
    select paciente_id, 'Outra', '2026-12-08 09:30-03', '2026-12-08 10:30-03' from clara.pedidos`)
  expect(await confirmar(pedido)).toEqual({ ok: false, motivo: 'conflito' })
  const p = await db.query(`select status from clara.pedidos`)
  expect(p.rows).toEqual([{ status: 'aberto' }])
  const n = await db.query<{ n: number }>(`select count(*)::int as n from clara.consultas`)
  expect(n.rows[0].n).toBe(1)
})

test('usuario_fora_do_painel_nao_encontra', async () => {
  expect(await confirmar(pedido, undefined, undefined, OUTRO)).toEqual({ ok: false, motivo: 'nao_encontrado' })
})

test('remarcar_cancela_antiga_e_liga_a_nova', async () => {
  const antiga = (await confirmar(pedido)).consulta_id!
  const r = await remarcar(antiga, '2026-12-09 09:00-03', '2026-12-09 10:00-03')
  expect(r.ok).toBe(true)
  const c = await db.query(`select status, remarcada_de, procedimento from clara.consultas where id = $1`, [r.consulta_id])
  expect(c.rows).toEqual([{ status: 'agendado', remarcada_de: antiga, procedimento: 'Limpeza' }])
  const a = await db.query(`select status from clara.consultas where id = $1`, [antiga])
  expect(a.rows).toEqual([{ status: 'cancelado' }])
})

test('remarcar_em_conflito_mantem_antiga', async () => {
  const antiga = (await confirmar(pedido)).consulta_id!
  await db.query(`insert into clara.consultas (paciente_id, procedimento, inicio, fim)
    select paciente_id, 'Outra', '2026-12-09 09:00-03', '2026-12-09 10:00-03' from clara.pedidos`)
  expect(await remarcar(antiga, '2026-12-09 09:00-03', '2026-12-09 10:00-03')).toEqual({ ok: false, motivo: 'conflito' })
  const a = await db.query(`select status from clara.consultas where id = $1`, [antiga])
  expect(a.rows).toEqual([{ status: 'confirmado' }])
})

test('anon_nao_executa', async () => {
  const e = await comoUsuario(db, 'anon', null, `select clara.confirmar_pedido(gen_random_uuid(), now(), now())`).then(() => null, (e) => e.code)
  expect(e).toBe('42501')
})

test('pedido_recusado_nao_confirma', async () => {
  await db.query(`update clara.pedidos set status = 'recusado'`)
  expect(await confirmar(pedido)).toEqual({ ok: false, motivo: 'nao_encontrado' })
  const n = await db.query<{ n: number }>(`select count(*)::int as n from clara.consultas`)
  expect(n.rows[0].n).toBe(0)
})

test('remarcar_finalizada_e_invalido_mas_faltou_pode', async () => {
  const antiga = (await confirmar(pedido)).consulta_id!
  await db.query(`update clara.consultas set status = 'finalizado'`)
  expect(await remarcar(antiga, '2026-12-09 09:00-03', '2026-12-09 10:00-03')).toEqual({ ok: false, motivo: 'invalido' })
  await db.query(`update clara.consultas set status = 'faltou'`)
  expect((await remarcar(antiga, '2026-12-09 09:00-03', '2026-12-09 10:00-03')).ok).toBe(true)
  const a = await db.query(`select status from clara.consultas where id = $1`, [antiga])
  expect(a.rows).toEqual([{ status: 'faltou' }])
})
