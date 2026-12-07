import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'

vi.mock('../site/Turnstile', () => ({ Turnstile: () => null }))

const abrir = (rota: string) => render(<MemoryRouter initialEntries={[rota]}><App /></MemoryRouter>)

describe('Vitrine /planos', () => {
  it('mostra os 3 cards com demo, preços e mensalidade só no painel', () => {
    expect(import.meta.env.VITE_SUPABASE_URL).toBeUndefined()
    abrir('/planos')
    expect(screen.getByRole('heading', { level: 1, name: 'Escolha o site da sua clínica' })).toBeInTheDocument()
    const esperado: [string, string][] = [['Landing', '/landing'], ['Institucional', '/'], ['Site com painel', '/painel']]
    for (const [nome, href] of esperado) {
      const card = screen.getByRole('heading', { name: nome }).closest('article') as HTMLElement
      expect(within(card).getByRole('link', { name: 'Ver demo' })).toHaveAttribute('href', href)
      expect(within(card).getByText('[PREÇO]')).toBeInTheDocument()
      expect(within(card).queryByText(/\[MENSALIDADE\]/) !== null).toBe(nome === 'Site com painel')
    }
    expect(screen.getAllByText('[PREÇO]')).toHaveLength(3)
    expect(screen.getAllByText(/\[MENSALIDADE\]/)).toHaveLength(1)
    expect(screen.getByText('Mais completo')).toBeInTheDocument()
    expect(screen.getByText('Login de demonstração fornecido na apresentação.')).toBeInTheDocument()
  })

  it('/landing tem o formulário de agendamento e não carrega o painel', () => {
    abrir('/landing')
    expect(screen.getByRole('heading', { name: 'Agende sua avaliação' })).toBeInTheDocument()
    expect(screen.getByLabelText('Seu nome')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Tratamentos' })).toBeInTheDocument()
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'))
    expect(hrefs).toContain('#tratamentos')
    expect(hrefs).not.toContain('#dentista')
    expect(hrefs).not.toContain('#convenios')
  })
})
