// @vitest-environment node
import { expect, test, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { handle, sha256Hex } from './handler'

const corpo = {
  nome: 'Ana',
  cpf: '529.982.247-25',
  email: 'ana@ex.com',
  telefone: '11987654321',
  tratamento: 'limpeza',
  dia: '2026-12-08',
  periodo: 'manha',
  chave: '00000000-0000-0000-0000-000000000001',
  consentimento: { versao: 'v1' },
  turnstileToken: 'tok',
  site_url: '',
}

const deps = (turnstile = true) => ({
  configurado: true,
  verificarTurnstile: vi.fn(async () => turnstile),
  chamarRpc: vi.fn(async () => ({ ok: true, pedido_id: 'p1' })),
  hashIp: vi.fn(async (ip: string) => `hash(${ip})`),
})

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://x/solicitar-agendamento', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })

test('token_invalido_400', async () => {
  const d = deps(false)
  const r = await handle(post(corpo), d)
  expect(r.status).toBe(400)
  expect(await r.json()).toEqual({ ok: false, motivo: 'captcha_invalido' })
  expect(d.chamarRpc).not.toHaveBeenCalled()
})

test('isca_preenchida_finge_sucesso_sem_rpc', async () => {
  const d = deps()
  const r = await handle(post({ ...corpo, site_url: 'http://spam' }), d)
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ ok: true })
  expect(d.chamarRpc).not.toHaveBeenCalled()
  expect(d.verificarTurnstile).not.toHaveBeenCalled()
})

test('ip_vai_como_hash_nunca_em_claro', async () => {
  const d = deps()
  const r = await handle(post(corpo, { 'x-forwarded-for': '6.6.6.6, 203.0.113.9' }), d)
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ ok: true, pedido_id: 'p1' })
  expect(d.verificarTurnstile).toHaveBeenCalledWith('tok', '203.0.113.9')
  expect(d.chamarRpc).toHaveBeenCalledWith({
    p_nome: 'Ana',
    p_cpf: '529.982.247-25',
    p_email: 'ana@ex.com',
    p_telefone: '11987654321',
    p_tratamento: 'limpeza',
    p_dia: '2026-12-08',
    p_periodo: 'manha',
    p_chave: corpo.chave,
    p_ip_hash: 'hash(203.0.113.9)',
    p_consentimento: { versao: 'v1' },
  })
  expect(JSON.stringify(d.chamarRpc.mock.calls)).not.toContain('203.0.113.9"')
})

test('motivo_da_rpc_volta_com_200', async () => {
  const d = deps()
  d.chamarRpc.mockResolvedValueOnce({ ok: false, motivo: 'pedido_aberto' } as never)
  const r = await handle(post(corpo, { 'cf-connecting-ip': '198.51.100.2' }), d)
  expect(r.status).toBe(200)
  expect(await r.json()).toEqual({ ok: false, motivo: 'pedido_aberto' })
  expect(d.hashIp).toHaveBeenCalledWith('198.51.100.2')
})

test('json_ruim_400_e_metodos', async () => {
  const r = await handle(post('{nao json'), deps())
  expect(r.status).toBe(400)
  expect(await r.json()).toEqual({ ok: false, motivo: 'dados_invalidos' })
  expect((await handle(new Request('http://x', { method: 'GET' }), deps())).status).toBe(405)
  const o = await handle(new Request('http://x', { method: 'OPTIONS' }), deps())
  expect(o.status).toBe(204)
  expect(o.headers.get('access-control-allow-origin')).toBe('*')
})

test('sha256_hex_de_ip_mais_salt', async () => {
  const esperado = createHash('sha256').update('203.0.113.9' + 'sal').digest('hex')
  expect(await sha256Hex('203.0.113.9' + 'sal')).toBe(esperado)
})

test('xff_forjado_a_esquerda_nao_muda_o_hash', async () => {
  const d = deps()
  await handle(post(corpo, { 'x-forwarded-for': '1.1.1.1, 203.0.113.9' }), d)
  await handle(post(corpo, { 'x-forwarded-for': '2.2.2.2, 203.0.113.9' }), d)
  expect(d.hashIp.mock.calls).toEqual([['203.0.113.9'], ['203.0.113.9']])
})

test('cf_connecting_ip_tem_prioridade_sobre_xff', async () => {
  const d = deps()
  await handle(post(corpo, { 'x-forwarded-for': '1.1.1.1, 10.0.0.1', 'cf-connecting-ip': '198.51.100.2' }), d)
  expect(d.hashIp).toHaveBeenCalledWith('198.51.100.2')
})

test('sem_secrets_falha_fechado_com_500_e_cors', async () => {
  const d = { ...deps(), configurado: false }
  const r = await handle(post(corpo), d)
  expect(r.status).toBe(500)
  expect(r.headers.get('access-control-allow-origin')).toBe('*')
  expect(d.verificarTurnstile).not.toHaveBeenCalled()
  expect(d.chamarRpc).not.toHaveBeenCalled()
  expect(d.hashIp).not.toHaveBeenCalled()
})
