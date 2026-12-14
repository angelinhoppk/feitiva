import { formatarData, hojeSP } from '../lib/datas'
import { supabase } from '../lib/supabase'
import { linkWhatsApp } from '../lib/whatsapp'

const somaDias = (iso: string, n: number) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10)
export const horaSP = (ts: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(ts))

export function gradeDoMes(ano: number, mes: number): { iso: string; doMes: boolean }[] {
  const primeiro = `${ano}-${String(mes).padStart(2, '0')}-01`
  const recuo = (new Date(`${primeiro}T12:00:00Z`).getUTCDay() + 6) % 7
  const diasNoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  const total = recuo + diasNoMes > 35 ? 42 : 35
  return Array.from({ length: total }, (_, i) => {
    const iso = somaDias(primeiro, i - recuo)
    return { iso, doMes: iso.slice(0, 7) === primeiro.slice(0, 7) }
  })
}

type Motivo = 'conflito' | 'ja_confirmado' | 'nao_encontrado' | 'invalido'

async function rpc<T>(fn: string, args: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export async function confirmarPedido(pedidoId: string, inicio: string, fim: string): Promise<{ ok: true; whatsapp: string } | { ok: false; motivo: Motivo }> {
  const r = await rpc<{ ok: boolean; motivo: Motivo; telefone: string; nome: string }>('confirmar_pedido', { p_pedido: pedidoId, p_inicio: inicio, p_fim: fim })
  if (!r.ok) return { ok: false, motivo: r.motivo }
  const texto = `Olá, ${r.nome}! Sua consulta na Clara Odontologia está confirmada para ${formatarData(hojeSP(new Date(inicio)))} às ${horaSP(inicio)}. Qualquer dúvida, é só responder esta mensagem.`
  return { ok: true, whatsapp: linkWhatsApp(r.telefone, texto) }
}

export async function remarcar(consultaId: string, novoInicio: string, novoFim: string): Promise<{ ok: true; consultaId: string } | { ok: false; motivo: Motivo }> {
  const r = await rpc<{ ok: boolean; motivo: Motivo; consulta_id: string }>('remarcar_consulta', { p_consulta: consultaId, p_inicio: novoInicio, p_fim: novoFim })
  return r.ok ? { ok: true, consultaId: r.consulta_id } : { ok: false, motivo: r.motivo }
}

export async function marcarStatus(consultaId: string, status: 'confirmado' | 'faltou' | 'cancelado' | 'aguardando' | 'atendimento' | 'finalizado'): Promise<void> {
  const { error } = await supabase.from('consultas').update({ status }).eq('id', consultaId)
  if (error) throw error
}
