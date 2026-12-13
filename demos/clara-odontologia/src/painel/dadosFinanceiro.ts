import { hojeSP } from '../lib/datas'
import { supabase } from '../lib/supabase'
import { mesDe, saldoPaciente, type ConsultaRel, type PacienteRel, type PedidoRel } from './calculosFinanceiro'

export type Forma = 'pix' | 'cartao' | 'dinheiro'
export interface PagamentoMes { id: string; pacienteId: string; nome: string; forma: Forma; valor_centavos: number; pago_em: string }
export interface DadosFinanceiro {
  pagamentos: PagamentoMes[]
  devedores: { pacienteId: string; nome: string; devendo: number }[]
  recebidoHoje: number
  recebidoMes: number
}
export interface DadosRelatorio {
  consultas: ConsultaRel[]
  pedidos: PedidoRel[]
  itens: { valor_centavos: number; situacao: string }[]
  pacientes: PacienteRel[]
}

const ok = <T,>(r: { data: T | null; error: unknown }): T => {
  if (r.error) throw r.error
  return r.data as T
}
const mm = (ano: number, mes: number) => `${ano}-${String(mes).padStart(2, '0')}`

export async function carregarFinanceiro(ano: number, mes: number): Promise<DadosFinanceiro> {
  const [pags, itens] = await Promise.all([
    supabase.from('pagamentos').select('id, paciente_id, valor_centavos, forma, pago_em, pacientes(nome)').order('pago_em', { ascending: false }),
    supabase.from('orcamento_itens').select('paciente_id, valor_centavos, situacao, pacientes(nome)'),
  ])
  const todos = (ok(pags) as any[]).map(p => ({ id: p.id, pacienteId: p.paciente_id, nome: p.pacientes.nome, forma: p.forma, valor_centavos: p.valor_centavos, pago_em: p.pago_em }) as PagamentoMes)
  const doMes = todos.filter(p => mesDe(p.pago_em) === mm(ano, mes))
  const soma = (xs: PagamentoMes[]) => xs.reduce((s, p) => s + p.valor_centavos, 0)

  const nomes = new Map<string, string>()
  const porPaciente = new Map<string, any[]>()
  for (const i of ok(itens) as any[]) {
    nomes.set(i.paciente_id, i.pacientes.nome)
    porPaciente.set(i.paciente_id, [...(porPaciente.get(i.paciente_id) ?? []), i])
  }
  const devedores = [...porPaciente].map(([pacienteId, its]) => ({
    pacienteId, nome: nomes.get(pacienteId)!, devendo: saldoPaciente(its, todos.filter(p => p.pacienteId === pacienteId)).devendo,
  })).filter(d => d.devendo > 0).sort((a, b) => b.devendo - a.devendo)

  const hoje = hojeSP()
  return { pagamentos: doMes, devedores, recebidoHoje: soma(todos.filter(p => hojeSP(new Date(p.pago_em)) === hoje)), recebidoMes: soma(doMes) }
}

export async function carregarRelatorio(): Promise<DadosRelatorio> {
  const [consultas, pedidos, itens, pacientes] = await Promise.all([
    supabase.from('consultas').select('paciente_id, inicio, status'),
    supabase.from('pedidos').select('paciente_id, criado_em'),
    supabase.from('orcamento_itens').select('valor_centavos, situacao'),
    supabase.from('pacientes').select('id, nome, origem'),
  ])
  return { consultas: ok(consultas) as ConsultaRel[], pedidos: ok(pedidos) as PedidoRel[], itens: ok(itens) as DadosRelatorio['itens'], pacientes: ok(pacientes) as PacienteRel[] }
}
