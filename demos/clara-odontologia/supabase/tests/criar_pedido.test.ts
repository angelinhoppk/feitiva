// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, expect, test } from 'vitest'
import { comoUsuario, novoBanco } from '../../tests/db'

let db: PGlite

beforeEach(async () => {
  db = await novoBanco()
})

const AGORA = '2026-12-07 10:00-03' // segunda-feira

type Res = { ok: boolean; pedido_id?: string; motivo?: string }

const criar = async (o: Partial<Record<string, string | null>> = {}, role: 'service_role' | 'anon' = 'service_role') => {
  const a = {
    nome: 'Ana',
    cpf: '52998224725',
    email: 'ana@ex.com',
    telefone: '(11) 98765-4321',
    tratamento: 'Limpeza',
    dia: '2026-12-08',
    periodo: 'manha',
    chave: crypto.randomUUID(),
    ip_hash: 'h1',
    agora: AGORA,
    consentimento: '{"versao":"v1","whatsapp":true}' as string | null,
    ...o,
  }
  const r = await comoUsuario<{ r: Res }>(
    db,
    role,
    null,
    `select clara.criar_pedido($1, $2, $3, $4, $5, $6::date, $7, $8::uuid, $9,
       $11::jsonb, $10::timestamptz) as r`,
    [a.nome, a.cpf, a.email, a.telefone, a.tratamento, a.dia, a.periodo, a.chave, a.ip_hash, a.agora, a.consentimento],
  )
  return r.rows[0].r
}

const sqlstate = (p: Promise<unknown>) => p.then(() => null, (e) => e.code)

test('idempotencia_mesma_chave_retorna_mesmo_pedido', async () => {
  const chave = crypto.randomUUID()
  const a = await criar({ chave })
  const b = await criar({ chave })
  expect(a.ok).toBe(true)
  expect(b).toEqual(a)
  const n = await db.query<{ n: number }>(`select count(*)::int as n from clara.pedidos`)
  expect(n.rows[0].n).toBe(1)
})

test('cpf_formatado_diferente_conta_como_mesmo', async () => {
  expect((await criar({ cpf: '529.982.247-25' })).ok).toBe(true)
  expect(await criar({ cpf: '52998224725' })).toEqual({ ok: false, motivo: 'pedido_aberto' })
})

test('limite_telefone_no_quarto_pedido_da_hora', async () => {
  for (const cpf of ['52998224725', '11144477735', '39053344705']) {
    expect((await criar({ cpf })).ok).toBe(true)
  }
  expect(await criar({ cpf: '12345678909', telefone: '5511987654321' })).toEqual({
    ok: false,
    motivo: 'limite_telefone',
  })
})

test('limite_ip_no_decimo_primeiro_pedido_da_hora', async () => {
  const cpfs = ['10000000019', '10000791989', '10001583816', '10002375753', '10003167690', '10003959520',
    '10004751400', '10005543339', '10006335276', '10007127103', '10007919042']
  // pacientes e telefones diferentes, mesmo ip
  for (let i = 0; i < 10; i++) {
    expect((await criar({ cpf: cpfs[i], telefone: `1198765430${i}`, ip_hash: 'ip' })).ok).toBe(true)
  }
  expect(await criar({ cpf: cpfs[10], telefone: '11987654399', ip_hash: 'ip' })).toEqual({
    ok: false,
    motivo: 'limite_ip',
  })
})

test('dia_domingo_bloqueado', async () => {
  expect(await criar({ dia: '2026-12-06', agora: '2026-12-06 10:00-03' })).toEqual({
    ok: false,
    motivo: 'dia_bloqueado',
  })
})

test('dia_passado_e_feriado_bloqueados', async () => {
  expect((await criar({ dia: '2026-12-05' })).motivo).toBe('dia_bloqueado')
  expect((await criar({ dia: '2026-12-25' })).motivo).toBe('dia_bloqueado')
})

test('dados_invalidos', async () => {
  for (const o of [
    { cpf: '11111111111' },
    { cpf: '52998224726' },
    { telefone: '1234' },
    { email: 'sem-arroba' },
    { nome: '  ' },
    { tratamento: '' },
    { periodo: 'madrugada' },
    { tratamento: 'limpeza' },
    { tratamento: 'Botox' },
    { nome: 'A'.repeat(121) },
    { email: 'a'.repeat(250) + '@ex.com' },
    { consentimento: JSON.stringify({ versao: 'v1', texto: 'x'.repeat(2000) }) },
  ]) {
    expect(await criar(o)).toEqual({ ok: false, motivo: 'dados_invalidos' })
  }
})

test('grava_paciente_normalizado_e_consentimento', async () => {
  await criar({ cpf: '529.982.247-25' })
  const p = await db.query<{ cpf: string; telefone: string; n: number }>(
    `select p.cpf, p.telefone, (select count(*)::int from clara.consentimentos c where c.paciente_id = p.id) as n
     from clara.pacientes p`,
  )
  expect(p.rows).toEqual([{ cpf: '52998224725', telefone: '5511987654321', n: 1 }])
})

test('anon_nao_executa', async () => {
  expect(await sqlstate(criar({}, 'anon'))).toBe('42501')
})

test('upsert_nao_sobrescreve_contato_existente', async () => {
  await criar({ email: 'a@ex.com', telefone: '11987654321' })
  await db.query(`update clara.pedidos set status = 'recusado'`)
  expect((await criar({ email: 'b@ex.com', telefone: '11912345678' })).ok).toBe(true)
  const p = await db.query(`select nome, email, telefone from clara.pacientes`)
  expect(p.rows).toEqual([{ nome: 'Ana', email: 'a@ex.com', telefone: '5511987654321' }])
})

test('sem_consentimento_recusa_e_nao_cria_nada', async () => {
  for (const consentimento of [null, '{}', '{"versao":"  "}']) {
    expect(await criar({ consentimento })).toEqual({ ok: false, motivo: 'dados_invalidos' })
  }
  const n = await db.query<{ n: number }>(
    `select (select count(*) from clara.pacientes) + (select count(*) from clara.pedidos)
          + (select count(*) from clara.consentimentos) as n`,
  )
  expect(Number(n.rows[0].n)).toBe(0)
})

test('aceita_limites_exatos', async () => {
  expect((await criar({ nome: 'A'.repeat(120), email: 'a'.repeat(247) + '@ex.com' })).ok).toBe(true)
})

test('paciente_novo_vem_com_origem_site_e_existente_mantem', async () => {
  await db.query(`insert into clara.pacientes (nome, cpf, origem) values ('Bia', '11144477735', 'Instagram')`)
  expect((await criar()).ok).toBe(true)
  expect((await criar({ cpf: '11144477735', telefone: '11912345678' })).ok).toBe(true)
  const p = await db.query(`select cpf, origem from clara.pacientes order by cpf`)
  expect(p.rows).toEqual([{ cpf: '11144477735', origem: 'Instagram' }, { cpf: '52998224725', origem: 'Site' }])
})
