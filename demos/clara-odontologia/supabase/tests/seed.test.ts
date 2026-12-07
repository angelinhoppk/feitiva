// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, expect, test } from 'vitest'
import { cpfValido } from '../../src/lib/validacao'
import { comoUsuario, novoBanco } from '../../tests/db'

const SEG = '2026-12-07' // segunda; 3 próximos dias úteis: 08, 09, 10
let db: PGlite

beforeAll(async () => {
  db = await novoBanco()
})

const resetar = (hoje: string) => db.query(`select clara.resetar_demo($1::date)`, [hoje])
const n = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(sql, params)).rows[0].n
const diaSP = (col: string) => `to_char(${col} at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')`

test('seed_sql_chama_resetar_demo', async () => {
  const sql = readFileSync(join(import.meta.dirname, '..', 'seed.sql'), 'utf8')
  expect(sql).toContain('select clara.resetar_demo();')
  await db.exec(sql)
  expect(await n(`select count(*)::int n from clara.pacientes`)).toBe(14)
})

test('saldo_do_joao_e_215000_com_90000_pagos', async () => {
  await resetar(SEG)
  const { rows } = await db.query<{ total: number; pago: number }>(`
    select
      (select coalesce(sum(valor_centavos), 0)::int from clara.orcamento_itens where paciente_id = p.id and situacao in ('aprovado','realizado')) as total,
      (select coalesce(sum(valor_centavos), 0)::int from clara.pagamentos where paciente_id = p.id) as pago
    from clara.pacientes p where p.nome = 'João Pedro Lima'`)
  expect(rows).toEqual([{ total: 215000, pago: 90000 }])
})

test('hoje_util_tem_as_oito_consultas_do_desenho', async () => {
  await resetar(SEG)
  const { rows } = await db.query<{ status: string }>(
    `select status from clara.consultas where ${diaSP('inicio')} = $1 order by inicio`, [SEG])
  expect(rows.map((r) => r.status)).toEqual(['cancelado', 'atendimento', 'aguardando', 'confirmado', 'confirmado', 'agendado', 'agendado', 'agendado'])
  expect(await n(`select count(*)::int n from clara.pagamentos where ${diaSP('pago_em')} = $1`, [SEG])).toBe(3)
})

test('tres_pedidos_abertos_nos_proximos_dias_uteis', async () => {
  const dias = async () => (await db.query<{ dia: string }>(
    `select to_char(dia, 'YYYY-MM-DD') dia from clara.pedidos where status = 'aberto' order by dia`)).rows.map((r) => r.dia)
  await resetar(SEG)
  expect(await dias()).toEqual(['2026-12-08', '2026-12-09', '2026-12-10'])
  await resetar('2026-12-24') // Natal (25) e domingo (27) pulados
  expect(await dias()).toEqual(['2026-12-26', '2026-12-28', '2026-12-29'])
  expect(await n(`select count(*)::int n from clara.pedidos where criado_em > '2026-12-25 00:00-03'`)).toBe(0)
})

test('domingo_nao_tem_consultas_nem_pagamentos_do_dia', async () => {
  await resetar('2026-12-06')
  expect(await n(`select count(*)::int n from clara.consultas where ${diaSP('inicio')} = '2026-12-06'`)).toBe(0)
  expect(await n(`select count(*)::int n from clara.pagamentos where ${diaSP('pago_em')} = '2026-12-06'`)).toBe(0)
})

test.each([SEG, '2026-12-24', '2027-01-02'])('invariantes_relativas_a_%s', async (hoje) => {
  await resetar(hoje)
  // nada em domingo nem feriado
  expect(await n(`select count(*)::int n from clara.consultas c
    where extract(dow from c.inicio at time zone 'America/Sao_Paulo') = 0
       or exists (select 1 from clara.feriados f where f.dia = (c.inicio at time zone 'America/Sao_Paulo')::date)`)).toBe(0)
  // pagamentos nunca depois de hoje
  expect(await n(`select count(*)::int n from clara.pagamentos where (pago_em at time zone 'America/Sao_Paulo')::date > $1::date`, [hoje])).toBe(0)
  // passado só finalizado; futuro nunca finalizado
  expect(await n(`select count(*)::int n from clara.consultas
    where ((inicio at time zone 'America/Sao_Paulo')::date < $1::date) <> (status = 'finalizado')
      and (inicio at time zone 'America/Sao_Paulo')::date <> $1::date`, [hoje])).toBe(0)
  // há agenda pela frente
  expect(await n(`select count(*)::int n from clara.consultas where (inicio at time zone 'America/Sao_Paulo')::date > $1::date`, [hoje])).toBeGreaterThan(20)
})

test('dente_24_tem_consulta_no_passado_com_o_mes_da_nota', async () => {
  await resetar(SEG)
  const { rows } = await db.query<{ nota: string; mes: string }>(`
    select d.nota, to_char(c.inicio at time zone 'America/Sao_Paulo', 'MM/YYYY') mes
    from clara.dentes d join clara.consultas c on c.paciente_id = d.paciente_id and c.dente = d.numero
    where d.numero = 24 and c.status = 'finalizado' and c.inicio < $1::date`, [SEG])
  expect(rows).toHaveLength(1)
  expect(rows[0].nota).toContain(rows[0].mes)
})

test('cpfs_validos_e_telefones_ficticios', async () => {
  await resetar(SEG)
  const { rows } = await db.query<{ cpf: string; telefone: string }>(`select cpf, telefone from clara.pacientes`)
  expect(rows).toHaveLength(14)
  expect(rows.filter((r) => !cpfValido(r.cpf))).toEqual([])
  expect(rows.filter((r) => !/^55119000000\d\d$/.test(r.telefone))).toEqual([])
})

test('rodar_duas_vezes_da_o_mesmo_resultado_e_preserva_login_e_feriados', async () => {
  const contagem = async () => (await db.query(`select
    (select count(*)::int from clara.pacientes) pa, (select count(*)::int from clara.pedidos) pe,
    (select count(*)::int from clara.consultas) co, (select count(*)::int from clara.dentes) de,
    (select count(*)::int from clara.orcamento_itens) oi, (select count(*)::int from clara.pagamentos) pg,
    (select count(*)::int from clara.consentimentos) cs, (select count(*)::int from clara.feriados) fe,
    (select count(*)::int from clara.usuarios_painel) up`)).rows[0]
  const uid = '00000000-0000-0000-0000-0000000000ff'
  await db.query(`insert into auth.users values ($1) on conflict do nothing`, [uid])
  await db.query(`insert into clara.usuarios_painel values ($1) on conflict do nothing`, [uid])
  await resetar(SEG)
  const a = await contagem()
  await resetar(SEG)
  expect(await contagem()).toEqual(a)
  expect(a).toMatchObject({ pe: 3, cs: 3, fe: 26, up: 1 })
})

test('padrao_usa_hoje_de_sp_sem_pagamento_no_futuro', async () => {
  await db.query(`select clara.resetar_demo()`)
  expect(await n(`select count(*)::int n from clara.pagamentos where pago_em > now()`)).toBe(0)
  expect(await n(`select count(*)::int n from clara.pedidos where dia <= (now() at time zone 'America/Sao_Paulo')::date`)).toBe(0)
})

test('so_service_role_executa', async () => {
  for (const role of ['anon', 'authenticated'] as const) {
    const e = await comoUsuario(db, role, null, `select clara.resetar_demo()`).then(() => null, (e) => e.code)
    expect(e).toBe('42501')
  }
  await comoUsuario(db, 'service_role', null, `select clara.resetar_demo()`)
})
