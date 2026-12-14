import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { Financeiro } from './Financeiro'
import { Relatorios } from './Relatorios'
import { carregarFinanceiro, carregarRelatorio } from './dadosFinanceiro'

vi.mock('./dadosFinanceiro', () => ({ carregarFinanceiro: vi.fn(), carregarRelatorio: vi.fn() }))

describe('Financeiro', () => {
  it('mostra os dois pagamentos do pagamento dividido, totais e devedores com link', async () => {
    vi.mocked(carregarFinanceiro).mockResolvedValue({
      pagamentos: [
        { id: 'a', pacienteId: 'p1', nome: 'João Pedro Lima', forma: 'pix', valor_centavos: 50000, pago_em: '2026-12-05T15:00:00Z' },
        { id: 'b', pacienteId: 'p1', nome: 'João Pedro Lima', forma: 'cartao', valor_centavos: 40000, pago_em: '2026-12-05T15:00:00Z' },
      ],
      devedores: [{ pacienteId: 'p2', nome: 'Beatriz Souza', devendo: 60000 }],
      recebidoHoje: 0, recebidoMes: 90000,
    })
    render(<MemoryRouter><Financeiro /></MemoryRouter>)
    expect(await screen.findByText('Pix')).toBeTruthy()
    expect(screen.getByText('Cartão')).toBeTruthy()
    expect(screen.getAllByText('05/12')).toHaveLength(2)
    await userEvent.click(screen.getByRole('button',{name:'Via Pix'}))
    expect(screen.queryByText('Cartão')).toBeNull()
    await userEvent.click(screen.getByRole('button',{name:'No cartão'}))
    expect(screen.queryByText('Pix')).toBeNull()
    await userEvent.click(screen.getByRole('button',{name:'Em dinheiro'}))
    expect(screen.getByText('Nenhum pagamento com essa forma.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button',{name:'Todas'}))
    expect(screen.getAllByText('05/12')).toHaveLength(2)
    expect(screen.getByText('Recebido no mês').nextSibling?.textContent).toBe('R$ 900,00')
    expect(screen.getByText('Recebido hoje').nextSibling?.textContent).toBe('R$ 0,00')
    expect(screen.getByRole('link', { name: 'Beatriz Souza' }).getAttribute('href')).toBe('/painel/pacientes/p2')
  })

  it('mostra erro e tenta de novo', async () => {
    vi.mocked(carregarFinanceiro).mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce({ pagamentos: [], devedores: [], recebidoHoje: 0, recebidoMes: 0 })
    render(<MemoryRouter><Financeiro /></MemoryRouter>)
    expect(await screen.findByText('Não foi possível carregar.')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Nenhum pagamento no mês.')).toBeTruthy()
  })
})

describe('Relatorios', () => {
  const agora = new Date()
  const noMes = agora.toISOString()
  const base = {
    consultas: [{ paciente_id: 'p1', inicio: noMes, status: 'agendado' }],
    pedidos: [], itens: [], pacientes: [{ id: 'p1', nome: 'Ana', origem: null }],
  }

  it('zero aparece como "0" e fonte vazia como "Sem dados no período"', async () => {
    vi.mocked(carregarRelatorio).mockResolvedValue(base)
    render(<MemoryRouter><Relatorios /></MemoryRouter>)
    const valor = async (titulo: string) => (await screen.findByText(titulo)).closest('section')?.lastElementChild?.textContent
    expect(await valor('Faltas')).toBe('0')
    expect(screen.getByText('Todos os períodos')).toBeTruthy()
    expect(screen.getByText('Situação de hoje')).toBeTruthy()
    expect(screen.getByText('0 de 0')).toBeTruthy()
    expect(screen.getByText('Itens de orçamento aprovados')).toBeTruthy()
    expect(await valor('Origem dos pedidos')).toBe('Sem dados no período')
    // cartões do mês dizem o período (revisão 2026-12-12)
    expect(screen.getAllByText(/^Mês: /)).toHaveLength(2)
  })

  it('lista pacientes sem retorno com link e navega de mês', async () => {
    vi.mocked(carregarRelatorio).mockResolvedValue({
      ...base,
      consultas: [{ paciente_id: 'p1', inicio: noMes, status: 'finalizado' }],
      itens: [{ valor_centavos: 1, situacao: 'aprovado' }, { valor_centavos: 1, situacao: 'pendente' }],
    })
    render(<MemoryRouter><Relatorios /></MemoryRouter>)
    expect(await screen.findByRole('link', { name: 'Ana' })).toBeTruthy()
    expect(screen.getByText('1 de 2')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Mês anterior' }))
    expect((await screen.findByText('Faltas')).closest('section')?.lastElementChild?.textContent).toBe('Sem dados no período')
  })
})
