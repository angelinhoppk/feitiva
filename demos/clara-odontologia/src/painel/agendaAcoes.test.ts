import { beforeEach, expect, test, vi } from 'vitest'
import { supabase } from '../lib/supabase'
import { linkWhatsApp } from '../lib/whatsapp'
import { confirmarPedido, gradeDoMes, remarcar } from './agendaAcoes'

vi.mock('../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }))
const rpc = vi.mocked(supabase.rpc) as unknown as ReturnType<typeof vi.fn>
beforeEach(() => rpc.mockReset())

test('gradeDoMes começa na segunda e completa semanas', () => {
  const g = gradeDoMes(2026, 12)
  expect(g[0]).toEqual({ iso: '2026-11-30', doMes: false })
  expect(g[1]).toEqual({ iso: '2026-12-01', doMes: true })
  expect(g).toHaveLength(35)
  expect(g[34]).toEqual({ iso: '2027-01-03', doMes: false })
  expect(gradeDoMes(2027, 2)).toHaveLength(35) // fev/27 começa na segunda, 28 dias
  expect(gradeDoMes(2026, 8)).toHaveLength(42) // ago/26 começa no sábado, 31 dias
})

test('linkWhatsApp', () => {
  expect(linkWhatsApp('+55 (11) 98765-4321', 'Olá, Ana! às 09:00')).toBe(
    'https://wa.me/5511987654321?text=Ol%C3%A1%2C%20Ana!%20%C3%A0s%2009%3A00',
  )
})

test('confirmarPedido chama a RPC e monta o WhatsApp', async () => {
  rpc.mockResolvedValue({ data: { ok: true, consulta_id: 'c1', telefone: '5511987654321', nome: 'Ana' }, error: null })
  const r = await confirmarPedido('p1', '2026-12-08T09:00:00-03:00', '2026-12-08T10:00:00-03:00')
  expect(rpc).toHaveBeenCalledWith('confirmar_pedido', {
    p_pedido: 'p1', p_inicio: '2026-12-08T09:00:00-03:00', p_fim: '2026-12-08T10:00:00-03:00',
  })
  expect(r).toEqual({
    ok: true,
    whatsapp: linkWhatsApp('5511987654321',
      'Olá, Ana! Sua consulta na Clara Odontologia está confirmada para ter, 08/12/2026 às 09:00. Qualquer dúvida, é só responder esta mensagem.'),
  })
})

test('confirmarPedido repassa o motivo', async () => {
  rpc.mockResolvedValue({ data: { ok: false, motivo: 'ja_confirmado' }, error: null })
  expect(await confirmarPedido('p1', 'a', 'b')).toEqual({ ok: false, motivo: 'ja_confirmado' })
})

test('remarcar chama a RPC', async () => {
  rpc.mockResolvedValue({ data: { ok: true, consulta_id: 'c2' }, error: null })
  expect(await remarcar('c1', 'a', 'b')).toEqual({ ok: true, consultaId: 'c2' })
  expect(rpc).toHaveBeenCalledWith('remarcar_consulta', { p_consulta: 'c1', p_inicio: 'a', p_fim: 'b' })
})

test('erro da RPC vira exceção', async () => {
  rpc.mockResolvedValue({ data: null, error: new Error('rede') })
  await expect(remarcar('c1', 'a', 'b')).rejects.toThrow('rede')
})
