import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { tituloDaTela } from './titulo'

// Revisão de 2026-12-12: menu compacto, títulos por tela e abas da ficha.
// O jsdom não aplica media queries: o botão Menu (só abaixo de 768 px) conta como oculto; o layout real é testado no navegador.
vi.mock('../lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('./dadosPacientes', () => ({ buscarPacientes: vi.fn(), carregarFicha: vi.fn(), salvarDente: vi.fn() }))

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })
const menuBtn = () => document.querySelector<HTMLButtonElement>('.cl-menu-btn')!

async function painel(rota = '/painel') {
  vi.stubEnv('VITE_DEMO_ABERTA', 'true')
  const { Layout } = await import('./Layout')
  // simula a tela estreita (o jsdom ignora media queries): botão Menu visível, menu fechado por padrão
  const estreita = document.createElement('style')
  estreita.textContent = '.cl-menu-btn{display:inline-flex!important}.cl-menu{display:none!important}.cl-menu.aberto{display:flex!important}'
  document.head.appendChild(estreita)
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes><Route path="/painel/*" element={<Layout />}><Route index element={<h1>Tela de início</h1>} /><Route path="agenda" element={<h1>Agenda</h1>} /></Route></Routes>
    </MemoryRouter>,
  )
}

describe('menu do painel', () => {
  it('botão Menu abre e fecha com aria-expanded; Escape fecha e devolve o foco ao botão', async () => {
    await painel()
    const botao = menuBtn()
    expect(botao).toHaveTextContent('Menu')
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    expect(botao).toHaveAttribute('aria-controls', 'cl-menu')
    await userEvent.click(botao)
    expect(menuBtn()).toHaveAttribute('aria-expanded', 'true')
    expect(menuBtn()).toHaveTextContent('Fechar')
    expect(document.getElementById('cl-menu')).toHaveClass('aberto')
    screen.getByRole('link', { name: 'Início' }).focus() // foco dentro do menu aberto
    await userEvent.keyboard('{Escape}')
    expect(menuBtn()).toHaveFocus()
    expect(document.getElementById('cl-menu')).not.toHaveClass('aberto')
  })

  it('trocar de tela fecha o menu; aviso fictício e acesso ao site ficam visíveis', async () => {
    await painel()
    await userEvent.click(menuBtn())
    await userEvent.click(screen.getByRole('link', { name: 'Agenda' }))
    expect(document.getElementById('cl-menu')).not.toHaveClass('aberto')
    expect(screen.getAllByText(/Demonstração · dados fictícios/).length).toBeGreaterThan(0)
    await userEvent.click(menuBtn())
    expect(screen.getByRole('link', { name: 'Ver o site da clínica' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: 'Agenda' })).toHaveAttribute('aria-current', 'page')
  })

  it('cada tela tem título próprio', async () => {
    expect(tituloDaTela('/painel')).toBe('Início')
    expect(tituloDaTela('/painel/agenda')).toBe('Agenda')
    expect(tituloDaTela('/painel/pacientes')).toBe('Pacientes')
    expect(tituloDaTela('/painel/pacientes/p1')).toBe('Ficha do paciente')
    expect(tituloDaTela('/painel/financeiro')).toBe('Financeiro')
    expect(tituloDaTela('/painel/relatorios')).toBe('Relatórios')
    await painel('/painel/agenda')
    expect(document.title).toBe('Agenda · Painel da Clara (demonstração)')
  })
})

describe('abas da ficha', () => {
  beforeEach(async () => {
    const { carregarFicha } = await import('./dadosPacientes')
    vi.mocked(carregarFicha).mockResolvedValue({
      paciente: { id: 'p1', nome: 'Paciente Teste', cpf: '00000000000', telefone: null, nascimento: null, responsavel: null, alergias: 'nao', alergias_detalhe: null },
      dentes: [], orcamento: [], pagamentos: [], historico: [],
    } as never)
  })

  it('setas, Home e End trocam de aba; painel ligado à aba; título com o nome', async () => {
    const { Ficha } = await import('./Ficha')
    render(<MemoryRouter initialEntries={['/painel/pacientes/p1']}><Routes><Route path="/painel/pacientes/:id" element={<Ficha />} /></Routes></MemoryRouter>)
    const lista = await screen.findByRole('tablist', { name: 'Ficha de Paciente Teste' })
    const abas = within(lista).getAllByRole('tab')
    expect(abas.map((a) => a.textContent)).toEqual(['Resumo', 'Odontograma', 'Orçamento', 'Histórico', 'Financeiro'])
    expect(abas.filter((a) => a.tabIndex === 0)).toHaveLength(1)
    const ativa = screen.getByRole('tab', { selected: true })
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', ativa.id)
    ativa.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Orçamento' })).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Orçamento' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{End}')
    expect(screen.getByRole('tab', { name: 'Financeiro' })).toHaveFocus()
    await userEvent.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: 'Resumo' })).toHaveFocus()
    await userEvent.keyboard('{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Financeiro' })).toHaveAttribute('aria-selected', 'true')
    expect(document.title).toBe('Paciente Teste · Ficha · Painel da Clara (demonstração)')
  })
})
