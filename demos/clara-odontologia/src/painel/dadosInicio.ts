import { supabase } from '../lib/supabase'

export type StatusConsulta = 'agendado' | 'confirmado' | 'aguardando' | 'atendimento' | 'finalizado' | 'faltou' | 'cancelado'

export interface DadosInicio {
  consultasHoje: { id: string; pacienteId: string; hora: string; nome: string; procedimento: string; status: StatusConsulta }[]
  pedidosAbertos: { id: string; nome: string; dia: string; periodo: string; tratamento: string; origem: string }[]
  recebidoHojeCentavos: number
  retornosPendentes: { pacienteId: string; nome: string; motivo: string; telefone: string }[]
}

const SP = 'T00:00:00-03:00'
const somaDias = (iso: string, n: number) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10)
const hora = (ts: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(ts))
const ok = <T,>(r: { data: T | null; error: unknown }): T => {
  if (r.error) throw r.error
  return r.data as T
}

export async function carregarInicio(hojeIso: string): Promise<DadosInicio> {
  const ini = hojeIso + SP
  const fim = somaDias(hojeIso, 1) + SP
  const desde = somaDias(hojeIso, -180) + SP

  const [hoje, pedidos, pagos, finalizadas, futuras] = await Promise.all([
    supabase.from('consultas').select('id, paciente_id, inicio, procedimento, status, pacientes(nome)').gte('inicio', ini).lt('inicio', fim).order('inicio'),
    supabase.from('pedidos').select('id, dia, periodo, tratamento, pacientes(nome, origem)').eq('status', 'aberto').order('dia'),
    supabase.from('pagamentos').select('valor_centavos').gte('pago_em', ini).lt('pago_em', fim),
    supabase.from('consultas').select('paciente_id, procedimento, inicio, pacientes(nome, telefone)').eq('status', 'finalizado').gte('inicio', desde).lt('inicio', fim).order('inicio', { ascending: false }),
    supabase.from('consultas').select('paciente_id').gte('inicio', fim).not('status', 'in', '(cancelado,faltou)'),
  ])

  const comFuturo = new Set(ok(futuras).map((c: { paciente_id: string }) => c.paciente_id))
  const retornos = new Map<string, DadosInicio['retornosPendentes'][number]>()
  for (const c of ok(finalizadas) as any[]) {
    if (!comFuturo.has(c.paciente_id) && !retornos.has(c.paciente_id))
      retornos.set(c.paciente_id, { pacienteId: c.paciente_id, nome: c.pacientes.nome, motivo: c.procedimento, telefone: c.pacientes.telefone ?? '' })
  }

  return {
    consultasHoje: (ok(hoje) as any[]).map(c => ({ id: c.id, pacienteId: c.paciente_id, hora: hora(c.inicio), nome: c.pacientes.nome, procedimento: c.procedimento, status: c.status })),
    pedidosAbertos: (ok(pedidos) as any[]).map(p => ({ id: p.id, nome: p.pacientes.nome, dia: p.dia, periodo: p.periodo, tratamento: p.tratamento, origem: p.pacientes.origem ?? '' })),
    recebidoHojeCentavos: (ok(pagos) as { valor_centavos: number }[]).reduce((s, p) => s + p.valor_centavos, 0),
    retornosPendentes: [...retornos.values()],
  }
}
