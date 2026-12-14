import { supabase } from '../lib/supabase'
import type { StatusConsulta } from './dadosInicio'

export interface DadosMes {
  consultas: { id: string; inicio: string; fim: string; status: StatusConsulta; nome: string; procedimento: string }[]
  pedidosAbertos: { id: string; nome: string; dia: string; periodo: string; tratamento: string }[]
}

const ok = <T,>(r: { data: T | null; error: unknown }): T => {
  if (r.error) throw r.error
  return r.data as T
}

export async function carregarMes(ano: number, mes: number): Promise<DadosMes> {
  const ini = `${ano}-${String(mes).padStart(2, '0')}-01`
  const fim = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, '0')}-01`
  const [consultas, pedidos] = await Promise.all([
    supabase.from('consultas').select('id, inicio, fim, status, procedimento, pacientes(nome)')
      .gte('inicio', `${ini}T00:00:00-03:00`).lt('inicio', `${fim}T00:00:00-03:00`).order('inicio'),
    supabase.from('pedidos').select('id, dia, periodo, tratamento, pacientes(nome)').eq('status', 'aberto').gte('dia', ini).lt('dia', fim),
  ])
  return {
    consultas: (ok(consultas) as any[]).map(c => ({ id: c.id, inicio: c.inicio, fim: c.fim, status: c.status, nome: c.pacientes.nome, procedimento: c.procedimento })),
    pedidosAbertos: (ok(pedidos) as any[]).map(p => ({ id: p.id, nome: p.pacientes.nome, dia: p.dia, periodo: p.periodo, tratamento: p.tratamento })),
  }
}
