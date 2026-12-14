// @vitest-environment node
import type { PGlite } from '@electric-sql/pglite'
import { beforeEach, expect, test } from 'vitest'
import { comoUsuario, novoBanco } from '../../tests/db'

let db: PGlite
const PAINEL = '00000000-0000-0000-0000-000000000001'
const OUTRO = '00000000-0000-0000-0000-000000000002'

beforeEach(async () => {
  db = await novoBanco()
  await db.exec(`
    insert into auth.users values ('${PAINEL}'), ('${OUTRO}');
    insert into clara.usuarios_painel values ('${PAINEL}');
    insert into clara.pacientes (nome, cpf, telefone) values
      ('João Pedro Lima', '52998224725', '11981234567'),
      ('Beatriz Souza', '11144477735', '11977776666');
  `)
})

const buscar = async (termo: string, uid = PAINEL) =>
  (await comoUsuario<{ nome: string }>(db, 'authenticated', uid, `select nome from clara.buscar_pacientes($1)`, [termo])).rows.map((r) => r.nome)

test('ignora_acento_e_caixa', async () => {
  expect(await buscar('joao')).toEqual(['João Pedro Lima'])
})

test('acha_por_cpf_com_pontuacao', async () => {
  expect(await buscar('529.982.247-25')).toEqual(['João Pedro Lima'])
})

test('acha_por_telefone_formatado', async () => {
  expect(await buscar('(11) 98123')).toEqual(['João Pedro Lima'])
})

test('termo_sem_digitos_nao_casa_tudo_por_cpf', async () => {
  expect(await buscar('zzz')).toEqual([])
})

test('nao_painel_recebe_zero_linhas', async () => {
  expect(await buscar('joao', OUTRO)).toEqual([])
})
