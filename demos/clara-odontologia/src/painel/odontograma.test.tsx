import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { idadeEm } from '../lib/datas'
import { Ficha } from './Ficha'
import { Pacientes } from './Pacientes'
import { saldoPaciente } from './calculosFinanceiro'
import { buscarPacientes, carregarFicha, salvarDente, type Ficha as FichaDados } from './dadosPacientes'

vi.mock('./dadosPacientes', () => ({ buscarPacientes: vi.fn(), carregarFicha: vi.fn(), salvarDente: vi.fn() }))

const paciente = { id: 'p1', nome: 'João Pedro Lima', cpf: '52998224725', telefone: '(11) 98123-4567', nascimento: '1992-03-12', responsavel: null, alergias: 'sim' as const, alergias_detalhe: 'penicilina' }
const item = (id: string, situacao: 'aprovado' | 'recusado' | 'realizado' | 'pendente', valor_centavos: number) =>
  ({ id, descricao: `Item ${id}`, dente: null, valor_centavos, situacao })
const ficha: FichaDados = {
  paciente,
  dentes: [{ numero: 36, estado: 'planejado', nota: 'Canal' }],
  orcamento: [item('a', 'aprovado', 100000), item('b', 'realizado', 50000), item('c', 'pendente', 70000), item('d', 'recusado', 30000)],
  pagamentos: [{ id: 'g1', valor_centavos: 90000, pago_em: '2026-11-01T12:00:00Z' }],
  historico: [{ id: 'h1', inicio: '2026-11-23T12:00:00Z', procedimento: 'Canal', dente: 36, status: 'finalizado' }],
}

const abrir = () => render(
  <MemoryRouter initialEntries={['/painel/pacientes/p1']}>
    <Routes><Route path="/painel/pacientes/:id" element={<Ficha />} /></Routes>
  </MemoryRouter>,
)

beforeEach(() => {
  vi.mocked(carregarFicha).mockResolvedValue(ficha)
  vi.mocked(salvarDente).mockResolvedValue(undefined)
})

describe('Ficha', () => {
  it('mostra 32 dentes e o painel do dente clicado', async () => {
    abrir()
    await screen.findByText('João Pedro Lima')
    expect(screen.getAllByRole('button', { name: /^Dente \d\d, / })).toHaveLength(32)
    await userEvent.click(screen.getByRole('button', { name: 'Dente 36, planejado' }))
    expect(screen.getByRole('heading', { name: 'Dente 36' })).toBeTruthy()
    expect(screen.getByText('Canal')).toBeTruthy()
  })

  it('marcar como realizado troca o símbolo e salva', async () => {
    abrir()
    await userEvent.click(await screen.findByRole('button', { name: 'Dente 36, planejado' }))
    await userEvent.click(screen.getByRole('button', { name: 'Marcar como realizado' }))
    const dente = await screen.findByRole('button', { name: 'Dente 36, realizado' })
    expect(dente.textContent).toContain('✓')
    expect(salvarDente).toHaveBeenCalledWith('p1', 36, 'realizado')
  })

  it('dente sem registro é saudável', async () => {
    abrir()
    expect((await screen.findByRole('button', { name: 'Dente 11, saudável' })).textContent).toContain('·')
  })

  it('alergia sim mostra selo com detalhe, idade e nascimento', async () => {
    abrir()
    expect(await screen.findByText('Alergia: penicilina')).toBeTruthy()
    expect(screen.getByText(/anos · nasc\. 12\/03\/1992 · \(11\) 98123-4567/)).toBeTruthy()
  })

  it('alergia sim sem detalhe mostra "Alergia relatada"', async () => {
    vi.mocked(carregarFicha).mockResolvedValue({ ...ficha, paciente: { ...paciente, alergias_detalhe: ' ' } })
    abrir()
    expect(await screen.findByText('Alergia relatada')).toBeTruthy()
  })

  it('alergias nao_informado nunca diz sem alergias', async () => {
    vi.mocked(carregarFicha).mockResolvedValue({ ...ficha, paciente: { ...paciente, alergias: 'nao_informado', alergias_detalhe: null, responsavel: 'Maria Lima' } })
    abrir()
    expect(await screen.findByText('Alergias: não informado')).toBeTruthy()
    expect(screen.queryByText(/sem alergias/i)).toBeNull()
    expect(screen.getByText(/Resp\.: Maria Lima/)).toBeTruthy()
  })

  it('orçamento soma só aprovado e realizado e mostra pago', async () => {
    expect(saldoPaciente(ficha.orcamento, []).total).toBe(150000)
    abrir()
    expect(await screen.findByText('Pago R$ 900,00 de R$ 1.500,00')).toBeTruthy()
    expect(screen.getByText('Pendente')).toBeTruthy()
    expect(screen.getByText('Recusado')).toBeTruthy()
  })

  it('mostra erro e tenta de novo', async () => {
    vi.mocked(carregarFicha).mockRejectedValueOnce(new Error('x'))
    abrir()
    expect(await screen.findByText(/Não foi possível carregar/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('João Pedro Lima')).toBeTruthy()
  })
})

describe('Pacientes', () => {
  it('busca com debounce e lista com link para a ficha', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(buscarPacientes).mockResolvedValue([paciente])
    render(<MemoryRouter><Pacientes /></MemoryRouter>)
    await userEvent.type(screen.getByRole('searchbox'), 'joao', { advanceTimers: vi.advanceTimersByTime })
    await act(() => vi.advanceTimersByTimeAsync(400))
    expect(buscarPacientes).toHaveBeenLastCalledWith('joao')
    expect(buscarPacientes).not.toHaveBeenCalledWith('jo')
    expect(screen.getByRole('link', { name: /João Pedro Lima/ }).getAttribute('href')).toBe('/painel/pacientes/p1')
    vi.useRealTimers()
  })
})

describe('Pacientes (?q)', () => {
  it('usa ?q como termo inicial', async () => {
    vi.mocked(buscarPacientes).mockResolvedValue([paciente])
    render(<MemoryRouter initialEntries={['/painel/pacientes?q=jo%C3%A3o']}><Pacientes /></MemoryRouter>)
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('joão')
    await screen.findByRole('link', { name: /João Pedro Lima/ })
    expect(buscarPacientes).toHaveBeenLastCalledWith('joão')
  })
})

describe('Ficha (histórico no fuso de SP)', () => {
  it('consulta 22h de SP aparece no dia de SP, não no dia UTC', async () => {
    vi.mocked(carregarFicha).mockResolvedValue({ ...ficha, historico: [{ ...ficha.historico[0], inicio: '2026-11-24T01:00:00Z' }] })
    abrir()
    expect(await screen.findByText('seg, 23/11/2026')).toBeTruthy()
  })
})

describe('Pacientes (corrida)', () => {
  it('resposta lenta da busca antiga não sobrescreve a nova', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let lenta!: (l: typeof paciente[]) => void
    vi.mocked(buscarPacientes)
      .mockReturnValueOnce(new Promise(r => { lenta = r }))
      .mockResolvedValueOnce([{ ...paciente, id: 'p2', nome: 'Joana Nova' }])
    render(<MemoryRouter><Pacientes /></MemoryRouter>)
    const campo = screen.getByRole('searchbox')
    await userEvent.type(campo, 'jo', { advanceTimers: vi.advanceTimersByTime })
    await act(() => vi.advanceTimersByTimeAsync(400))
    await userEvent.type(campo, 'ao', { advanceTimers: vi.advanceTimersByTime })
    await act(() => vi.advanceTimersByTimeAsync(400))
    expect(screen.getByRole('link', { name: /Joana Nova/ })).toBeTruthy()
    await act(async () => lenta([paciente]))
    expect(screen.queryByRole('link', { name: /João Pedro Lima/ })).toBeNull()
    expect(screen.getByRole('link', { name: /Joana Nova/ })).toBeTruthy()
    vi.useRealTimers()
  })
})

describe('idadeEm', () => {
  it('conta aniversário', () => {
    expect(idadeEm('1992-03-12', '2026-12-07')).toBe(34)
    expect(idadeEm('1992-12-08', '2026-12-07')).toBe(33)
    expect(idadeEm('1992-12-07', '2026-12-07')).toBe(34)
  })
})

describe('Ficha: abas', () => {
  it('cada aba troca o conteúdo', async () => {
    abrir()
    await screen.findByText('João Pedro Lima')
    expect(screen.queryByRole('tab', { name: 'Anamnese' })).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Resumo' }))
    expect(screen.getByText('529.982.247-25')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Dente 36/ })).toBeNull()
    await userEvent.click(screen.getByRole('tab', { name: 'Financeiro' }))
    expect(screen.getByText('R$ 900,00')).toBeTruthy()
    await userEvent.click(screen.getByRole('tab', { name: 'Histórico' }))
    expect(screen.getByText('Canal · dente 36')).toBeTruthy()
    await userEvent.click(screen.getByRole('tab', { name: 'Orçamento' }))
    expect(screen.getByText('Item a')).toBeTruthy()
    await userEvent.click(screen.getByRole('tab', { name: 'Odontograma' }))
    expect(screen.getByRole('button', { name: 'Dente 36, planejado' })).toBeTruthy()
  })

  it('telefone aparece formatado', async () => {
    vi.mocked(carregarFicha).mockResolvedValue({ ...ficha, paciente: { ...paciente, telefone: '5511900000009' } })
    abrir()
    expect(await screen.findByText(/\(11\) 90000-0009/)).toBeTruthy()
  })
})

it('alterna dentições, mantém as seleções e reverte realizado sem perder a nota', async () => {
  abrir()
  const clicar = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', {name}))
  await clicar(/Infantil/)
  expect(screen.getAllByRole('button',{name:/^Dente /}).map(e=>e.getAttribute('aria-label')?.slice(6,8))).toEqual(
    '55 54 53 52 51 61 62 63 64 65 85 84 83 82 81 71 72 73 74 75'.split(' '))
  await clicar(/^Dente 54,/)
  expect(screen.getByText('Primeiro molar')).toBeTruthy()
  await clicar('Marcar como realizado')
  expect(salvarDente).toHaveBeenCalledWith('p1',54,'realizado')
  await clicar(/Permanente/)
  expect(screen.getByRole('heading',{name:'Dente 36'})).toBeTruthy()
  await clicar('Marcar como realizado')
  await clicar('Desmarcar como realizado')
  expect(salvarDente).toHaveBeenCalledWith('p1',36,'planejado')
  expect(screen.getByText('Canal')).toBeTruthy()
  await clicar(/Infantil/)
  expect(screen.getByRole('heading',{name:'Dente 54'})).toBeTruthy()
  await clicar('Desmarcar como realizado')
  expect(salvarDente).toHaveBeenCalledWith('p1',54,'planejado')
  expect(await screen.findByRole('button',{name:'Dente 54, planejado'})).toBeTruthy()
})

it.each([36, 54])('retira o planejamento do dente %i e mantém a nota', async numero => {
  vi.mocked(carregarFicha).mockResolvedValueOnce({...ficha, dentes:[{numero, estado:'planejado', nota:'Nota preservada'}]})
  abrir()
  const clicar = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', {name}))
  if (numero === 54) await clicar(/Infantil/)
  await clicar('Dente ' + numero + ', planejado')
  await clicar('Desmarcar como planejado')
  expect(await screen.findByRole('button',{name:'Dente ' + numero + ', saudável'})).toBeTruthy()
  expect(salvarDente).toHaveBeenCalledWith('p1', numero, 'saudavel')
  expect(screen.getByText('Nota preservada')).toBeTruthy()
  expect(screen.queryByText('Desmarcar como planejado')).toBeNull()
  await clicar('Planejar tratamento')
  expect(await screen.findByRole('button',{name:'Dente ' + numero + ', planejado'})).toBeTruthy()
})
