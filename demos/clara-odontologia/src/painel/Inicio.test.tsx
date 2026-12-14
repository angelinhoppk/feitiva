import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { Inicio } from './Inicio'
import { RotaProtegida } from './RotaProtegida'
import { useSalvamento } from './useSalvamento'
import { carregarInicio } from './dadosInicio'
import { useSessao } from './sessao'
import { marcarStatus } from './agendaAcoes'

vi.mock('./dadosInicio', () => ({ carregarInicio: vi.fn() }))
vi.mock('./agendaAcoes', () => ({ marcarStatus: vi.fn() }))
vi.mock('./sessao', () => ({ useSessao: vi.fn() }))

const dados = {
  consultasHoje: [
    { id: 'c1', pacienteId: 'pa1', hora: '09:00', nome: 'João Pedro Lima', procedimento: 'Canal', status: 'atendimento' as const },
    { id: 'c2', pacienteId: 'pa2', hora: '10:00', nome: 'Beatriz Souza', procedimento: 'Avaliação', status: 'aguardando' as const },
    { id: 'c3', pacienteId: 'pa3', hora: '11:00', nome: 'Rafael Costa', procedimento: 'Clareamento', status: 'confirmado' as const },
    { id: 'c4', pacienteId: 'pa4', hora: '15:30', nome: 'Lucas Ferreira', procedimento: 'Implante', status: 'agendado' as const },
    { id: 'c5', pacienteId: 'pa5', hora: '08:30', nome: 'Mariana Alves', procedimento: 'Limpeza', status: 'cancelado' as const },
  ],
  pedidosAbertos: [
    { id: 'p1', nome: 'Ana Paula Rocha', dia: '2026-12-09', periodo: 'manha', tratamento: 'Avaliação', origem: 'Instagram' },
  ],
  recebidoHojeCentavos: 124000,
  retornosPendentes: [
    { pacienteId: 'x1', nome: 'Carlos Eduardo', motivo: 'Implante', telefone: '5511900000009' },
    { pacienteId: 'x2', nome: 'Patrícia Gomes', motivo: 'Alinhadores', telefone: '5511900000010' },
    { pacienteId: 'x3', nome: 'Fernanda Dias', motivo: 'Limpeza', telefone: '5511900000011' },
  ],
}

const ONDE = { atual: '' }
function Onde() {
  const l = useLocation()
  ONDE.atual = l.pathname + l.search
  return null
}
const renderizar = () => render(<MemoryRouter><Inicio /><Onde /></MemoryRouter>)
const linha = (nome: string) => screen.getByText(nome).closest('li')!
const horaSP = (h: string) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`2026-12-07T${h}:00-03:00`))
}

describe('Inicio', () => {
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

  it('mostra os 4 números e as listas', async () => {
    horaSP('09:00')
    vi.mocked(carregarInicio).mockResolvedValue(dados)
    render(<MemoryRouter><Inicio /></MemoryRouter>)
    expect(await screen.findByText('Bom dia, Dra. Clara')).toBeTruthy()
    const num = (rotulo: string) => screen.getByRole('link', { name: new RegExp(rotulo) }).textContent
    expect(num('Consultas hoje')).toContain('5')
    expect(num('Pedidos do site')).toContain('1')
    expect(num('Recebido hoje')).toContain('R$ 1.240,00')
    expect(num('Retornos pendentes')).toContain('3')
    expect(screen.getByText('Em atendimento')).toBeTruthy()
    expect(screen.getByText('Aguardando')).toBeTruthy()
    expect(screen.getByText('Ana Paula Rocha')).toBeTruthy()
    expect(screen.getByText('Carlos Eduardo')).toBeTruthy()
  })

  it.each([['11:59', 'Bom dia'], ['12:00', 'Boa tarde'], ['17:59', 'Boa tarde'], ['18:00', 'Boa noite']])('às %s diz %s', async (h, saudacao) => {
    horaSP(h)
    vi.mocked(carregarInicio).mockResolvedValue(dados)
    renderizar()
    expect(await screen.findByRole('heading', { name: `${saudacao}, Dra. Clara` })).toBeTruthy()
  })

  it('botão do próximo passo por status e recarrega', async () => {
    vi.mocked(carregarInicio).mockResolvedValue(dados)
    vi.mocked(marcarStatus).mockResolvedValue(undefined)
    renderizar()
    await screen.findByText('João Pedro Lima')
    const passos: [string, string, string][] = [
      ['Lucas Ferreira', 'Confirmar', 'confirmado'],
      ['Rafael Costa', 'Chegou', 'aguardando'],
      ['Beatriz Souza', 'Iniciar atendimento', 'atendimento'],
      ['João Pedro Lima', 'Finalizar', 'finalizado'],
    ]
    for (const [nome, botao, status] of passos) {
      const chamadas = vi.mocked(carregarInicio).mock.calls.length
      await userEvent.click(within(linha(nome)).getByRole('button', { name: new RegExp(`^${botao}: ${nome}, `) }))
      expect(marcarStatus).toHaveBeenLastCalledWith(expect.any(String), status)
      await screen.findByText('Rafael Costa')
      expect(vi.mocked(carregarInicio).mock.calls.length).toBeGreaterThan(chamadas)
    }
    expect(within(linha('Mariana Alves')).queryAllByRole('button')).toHaveLength(0)
  })

  it('links: ficha, pedido na agenda do dia, WhatsApp do retorno e busca', async () => {
    vi.mocked(carregarInicio).mockResolvedValue(dados)
    renderizar()
    await screen.findByText('João Pedro Lima')
    expect(within(linha('João Pedro Lima')).getByRole('link', { name: 'Abrir ficha de João Pedro Lima, consulta das 09:00' }).getAttribute('href')).toBe('/painel/pacientes/pa1')
    expect(screen.getByRole('link', { name: /^Confirmar horário do pedido de/ }).getAttribute('href')).toBe('/painel/agenda?dia=2026-12-09')
    const chamar = within(linha('Carlos Eduardo')).getByRole('link', { name: 'Chamar Carlos Eduardo no WhatsApp (abre em nova aba)' })
    expect(chamar.getAttribute('target')).toBe('_blank')
    expect(chamar.getAttribute('rel')).toBe('noopener')
    expect(chamar.getAttribute('href')).toBe('https://wa.me/5511900000009?text=' + encodeURIComponent('Olá, Carlos Eduardo! Está na hora do seu retorno na Clara Odontologia. Quer agendar?'))
    expect(screen.queryByRole('button', { name: /Novo agendamento/ })).toBeNull()
    await userEvent.type(screen.getByRole('searchbox'), 'joão{Enter}')
    expect(ONDE.atual).toBe('/painel/pacientes?q=jo%C3%A3o')
  })

  it('listas vazias', async () => {
    vi.mocked(carregarInicio).mockResolvedValue({ ...dados, pedidosAbertos: [], retornosPendentes: [] })
    renderizar()
    expect(await screen.findByText('Nenhum pedido esperando')).toBeTruthy()
    expect(screen.getByText('Nenhum retorno pendente')).toBeTruthy()
  })

  it('mostra erro e tenta de novo', async () => {
    horaSP('09:00')
    vi.mocked(carregarInicio).mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce(dados)
    render(<MemoryRouter><Inicio /></MemoryRouter>)
    expect(await screen.findByText(/Não foi possível carregar/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(await screen.findByText('Bom dia, Dra. Clara')).toBeTruthy()
  })
})

describe('RotaProtegida', () => {
  const renderizar = () => render(
    <MemoryRouter initialEntries={['/painel']}>
      <Routes>
        <Route path="/painel/login" element={<p>tela de login</p>} />
        <Route path="/painel" element={<RotaProtegida><p>conteúdo</p></RotaProtegida>} />
      </Routes>
    </MemoryRouter>,
  )

  it('sem sessão redireciona para o login', () => {
    vi.mocked(useSessao).mockReturnValue({ carregando: false, sessao: null })
    renderizar()
    expect(screen.getByText('tela de login')).toBeTruthy()
  })

  it('enquanto verifica não mostra nada', () => {
    vi.mocked(useSessao).mockReturnValue({ carregando: true, sessao: null })
    renderizar()
    expect(screen.queryByText('tela de login')).toBeNull()
    expect(screen.queryByText('conteúdo')).toBeNull()
  })

  it('com sessão mostra o conteúdo', () => {
    vi.mocked(useSessao).mockReturnValue({ carregando: false, sessao: {} as never })
    renderizar()
    expect(screen.getByText('conteúdo')).toBeTruthy()
  })
})

describe('useSalvamento', () => {
  it('passa por salvando e falhou quando a promise rejeita', async () => {
    const { result } = renderHook(() => useSalvamento())
    expect(result.current.estado).toBe('ocioso')
    let rejeitar!: (e: Error) => void
    let p!: Promise<unknown>
    act(() => { p = result.current.executar(() => new Promise((_, rej) => { rejeitar = rej })) })
    expect(result.current.estado).toBe('salvando')
    const falha = expect(p).rejects.toThrow('boom')
    await act(async () => { rejeitar(new Error('boom')) })
    await falha
    expect(result.current.estado).toBe('falhou')
  })

  it('vai para salvo e devolve o resultado', async () => {
    const { result } = renderHook(() => useSalvamento())
    let r: number | undefined
    await act(async () => { r = await result.current.executar(async () => 7) })
    expect(r).toBe(7)
    expect(result.current.estado).toBe('salvo')
  })
})
