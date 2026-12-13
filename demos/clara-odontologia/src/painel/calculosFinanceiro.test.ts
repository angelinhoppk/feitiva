import { describe, expect, it } from 'vitest'
import { relatorioMes, saldoPaciente } from './calculosFinanceiro'

const item = (valor_centavos: number, situacao: string) => ({ valor_centavos, situacao }) as never

describe('saldoPaciente', () => {
  it('pagamento dividido (Pix R$ 500 + cartão R$ 400) soma R$ 900', () => {
    const r = saldoPaciente([item(150000, 'aprovado')], [{ valor_centavos: 50000 }, { valor_centavos: 40000 }])
    expect(r).toEqual({ total: 150000, pago: 90000, devendo: 60000 })
  })

  it('total = aprovado + realizado; pendente e recusado não contam; devendo nunca negativo', () => {
    const itens = [item(100000, 'aprovado'), item(50000, 'realizado'), item(70000, 'pendente'), item(30000, 'recusado')]
    expect(saldoPaciente(itens, []).total).toBe(150000)
    expect(saldoPaciente(itens, [{ valor_centavos: 200000 }]).devendo).toBe(0)
  })
})

describe('relatorioMes', () => {
  const pac = (id: string, origem: string | null) => ({ id, nome: `P${id}`, origem })
  const pacientes = [pac('1', 'Instagram'), pac('2', null), pac('3', 'Instagram'), pac('4', 'Google')]
  const c = (paciente_id: string, inicio: string, status: string) => ({ paciente_id, inicio, status }) as never
  const consultas = [
    c('1', '2026-12-03T13:00:00Z', 'faltou'),
    c('2', '2026-12-04T13:00:00Z', 'faltou'),
    c('3', '2026-11-20T13:00:00Z', 'faltou'),
    c('1', '2026-12-05T13:00:00Z', 'finalizado'), // 1: finalizado, sem futura -> sem retorno
    c('3', '2026-12-02T13:00:00Z', 'finalizado'), // 3: tem futura
    c('3', '2026-12-20T13:00:00Z', 'agendado'),
    c('4', '2026-05-01T13:00:00Z', 'finalizado'), // fora dos 180 dias
  ]
  const pedidos = [
    { paciente_id: '1', criado_em: '2026-12-01T12:00:00Z' },
    { paciente_id: '2', criado_em: '2026-12-02T12:00:00Z' },
    { paciente_id: '3', criado_em: '2026-12-03T12:00:00Z' },
    { paciente_id: '4', criado_em: '2026-11-03T12:00:00Z' },
  ]
  const itens = [item(1, 'aprovado'), item(1, 'realizado'), item(1, 'pendente'), item(1, 'recusado'), item(1, 'pendente')]

  it('calcula o mês', () => {
    const r = relatorioMes(consultas, pedidos, itens, pacientes, '2026-12-07', '2026-12')
    expect(r.faltas).toBe(2)
    expect(r.orcamentosAprovados).toBe(2)
    expect(r.orcamentosApresentados).toBe(5)
    expect(r.semRetorno.map(p => p.nome)).toEqual(['P1'])
    expect(r.porOrigem).toEqual({ Instagram: 2, 'Não informado': 1 })
  })

  it('mês sem nada dá zeros, não erro', () => {
    const r = relatorioMes([], [], [], [], '2026-12-07', '2026-12')
    expect(r).toEqual({ faltas: 0, orcamentosAprovados: 0, orcamentosApresentados: 0, semRetorno: [], porOrigem: {} })
  })
})
