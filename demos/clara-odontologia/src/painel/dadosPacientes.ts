import { supabase } from '../lib/supabase'

export type EstadoDente = 'saudavel' | 'existente' | 'planejado' | 'realizado' | 'ausente'
export type SituacaoItem = 'aprovado' | 'recusado' | 'realizado' | 'pendente'

export interface Paciente {
  id: string
  nome: string
  cpf: string
  telefone: string | null
  nascimento: string | null
  responsavel: string | null
  alergias: 'sim' | 'nao' | 'nao_informado'
  alergias_detalhe: string | null
}
export interface Dente { numero: number; estado: EstadoDente; nota: string | null }
export interface ItemOrcamento { id: string; descricao: string; dente: number | null; valor_centavos: number; situacao: SituacaoItem }
export interface Pagamento { id: string; valor_centavos: number; pago_em: string }
export interface ItemHistorico { id: string; inicio: string; procedimento: string; dente: number | null; status: 'finalizado' | 'cancelado' }
export interface Ficha {
  paciente: Paciente
  dentes: Dente[]
  orcamento: ItemOrcamento[]
  pagamentos: Pagamento[]
  historico: ItemHistorico[]
}

const ok = <T,>(r: { data: T | null; error: unknown }): T => {
  if (r.error) throw r.error
  return r.data as T
}

export async function buscarPacientes(termo: string): Promise<Paciente[]> {
  return ok(await supabase.rpc('buscar_pacientes', { termo })) as Paciente[]
}

export async function carregarFicha(pacienteId: string): Promise<Ficha> {
  const [paciente, dentes, orcamento, pagamentos, historico] = await Promise.all([
    supabase.from('pacientes').select('*').eq('id', pacienteId).single(),
    supabase.from('dentes').select('numero, estado, nota').eq('paciente_id', pacienteId),
    supabase.from('orcamento_itens').select('id, descricao, dente, valor_centavos, situacao').eq('paciente_id', pacienteId),
    supabase.from('pagamentos').select('id, valor_centavos, pago_em').eq('paciente_id', pacienteId),
    supabase.from('consultas').select('id, inicio, procedimento, dente, status').eq('paciente_id', pacienteId)
      .in('status', ['finalizado', 'cancelado']).order('inicio', { ascending: false }),
  ])
  return {
    paciente: ok(paciente) as Paciente,
    dentes: ok(dentes) as Dente[],
    orcamento: ok(orcamento) as ItemOrcamento[],
    pagamentos: ok(pagamentos) as Pagamento[],
    historico: ok(historico) as ItemHistorico[],
  }
}

export async function salvarDente(pacienteId: string, numero: number, estado: EstadoDente, nota?: string | null): Promise<void> {
  const linha = { paciente_id: pacienteId, numero, estado, ...(nota !== undefined && { nota }) }
  ok(await supabase.from('dentes').upsert(linha, { onConflict: 'paciente_id,numero' }))
}
