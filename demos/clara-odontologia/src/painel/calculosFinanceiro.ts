import { hojeSP } from '../lib/datas'

const somaDias = (iso: string, n: number) => new Date(new Date(`${iso}T12:00:00Z`).getTime() + n * 864e5).toISOString().slice(0, 10)
const sum = (xs: { valor_centavos: number }[]) => xs.reduce((s, x) => s + x.valor_centavos, 0)

/** Mês ('YYYY-MM') de um timestamp, em horário de São Paulo. */
export const mesDe = (ts: string) => hojeSP(new Date(ts)).slice(0, 7)

/** Regra única: item conta no orçamento se aprovado ou realizado. */
export const contaNoOrcamento = (i: { situacao: string }) => i.situacao === 'aprovado' || i.situacao === 'realizado'

/** Regra única: total do orçamento = aprovado + realizado. */
export function saldoPaciente(itens: { valor_centavos: number; situacao: string }[], pagamentos: { valor_centavos: number }[]) {
  const total = sum(itens.filter(contaNoOrcamento))
  const pago = sum(pagamentos)
  return { total, pago, devendo: Math.max(0, total - pago) }
}

export interface PacienteRel { id: string; nome: string; origem: string | null }
export interface ConsultaRel { paciente_id: string; inicio: string; status: string }
export interface PedidoRel { paciente_id: string; criado_em: string }

/**
 * Atenção: a regra de semRetorno duplica a de retornosPendentes em dadosInicio.ts
 * (finalizado nos últimos 180 dias, sem consulta futura não cancelada/faltou).
 */
export function relatorioMes(
  consultas: ConsultaRel[], pedidos: PedidoRel[], itens: { valor_centavos: number; situacao: string }[],
  pacientes: PacienteRel[], hojeIso: string, mes: string,
) {
  const faltas = consultas.filter(c => c.status === 'faltou' && mesDe(c.inicio) === mes).length
  const orcamentosAprovados = itens.filter(contaNoOrcamento).length

  const desde = somaDias(hojeIso, -180)
  const dia = (ts: string) => hojeSP(new Date(ts))
  const comFuturo = new Set(consultas.filter(c => dia(c.inicio) > hojeIso && c.status !== 'cancelado' && c.status !== 'faltou').map(c => c.paciente_id))
  const finalizados = new Set(consultas.filter(c => c.status === 'finalizado' && dia(c.inicio) >= desde && dia(c.inicio) <= hojeIso).map(c => c.paciente_id))
  const semRetorno = pacientes.filter(p => finalizados.has(p.id) && !comFuturo.has(p.id))

  const doMes = new Set(pedidos.filter(p => mesDe(p.criado_em) === mes).map(p => p.paciente_id))
  const porOrigem: Record<string, number> = {}
  for (const p of pacientes.filter(p => doMes.has(p.id))) {
    const k = p.origem || 'Não informado'
    porOrigem[k] = (porOrigem[k] ?? 0) + 1
  }

  return { faltas, orcamentosAprovados, orcamentosApresentados: itens.length, semRetorno, porOrigem }
}
