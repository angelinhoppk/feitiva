import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { FormAgendamento } from './FormAgendamento'
import { Home, TRATAMENTOS_CARTOES } from './Home'

// Revisão de 2026-12-12: formulário de demonstração sem CPF e sem coleta real; cartões escolhem o tratamento
const fetchMock = vi.fn()
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock) })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const pagina = () => render(<MemoryRouter><Home /></MemoryRouter>)

describe('simulação (padrão, sem VITE_ENVIO_REAL)', () => {
  it('avisa antes dos campos, não pede CPF nem carrega o Turnstile', () => {
    render(<MemoryRouter><FormAgendamento /></MemoryRouter>)
    const form = screen.getByRole('button', { name: 'Simular pedido de avaliação' }).closest('form')!
    const aviso = within(form).getByText(/Nada do que você digitar sai do seu navegador/)
    const tratamento = within(form).getByLabelText('Tratamento')
    expect(aviso.compareDocumentPosition(tratamento) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(form).queryByLabelText('CPF')).toBeNull()
    expect(document.querySelector('script[src*="turnstile"]')).toBeNull()
  })

  it('dados fictícios + simular não chama a rede e mostra o pedido simulado com foco', async () => {
    render(<MemoryRouter><FormAgendamento /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Preencher com dados fictícios' }))
    expect(screen.getByLabelText('Seu nome')).toHaveValue('Paciente Fictício')
    expect(screen.getByLabelText('E-mail')).toHaveValue('paciente@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Simular pedido de avaliação' }))
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent(/Pedido simulado: avaliação/)
    expect(status).toHaveTextContent(/Nada foi enviado/)
    expect(status).toHaveFocus()
    expect(fetchMock).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Fazer outro pedido' }))
    expect(screen.getByLabelText('Seu nome')).toHaveValue('')
  })

  it('erro leva o foco ao primeiro campo inválido e marca aria-invalid', async () => {
    render(<MemoryRouter><FormAgendamento /></MemoryRouter>)
    await userEvent.type(screen.getByLabelText('Seu nome'), 'Teste')
    await userEvent.click(screen.getByRole('button', { name: 'Simular pedido de avaliação' }))
    const email = screen.getByRole('textbox', { name: /E-mail/ })
    expect(email).toHaveFocus()
    expect(email).toHaveAttribute('aria-invalid', 'true')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('cartões de tratamento', () => {
  it('os cinco cartões têm link com nome próprio', () => {
    pagina()
    const nomes = TRATAMENTOS_CARTOES.map((t) => t.nome)
    expect(nomes).toHaveLength(5)
    for (const n of nomes) expect(screen.getByRole('link', { name: `Agendar ${n.toLowerCase()}` })).toBeInTheDocument()
  })

  it.each(TRATAMENTOS_CARTOES.map((t) => t.nome))('Agendar %s escolhe o tratamento e leva o foco ao campo', async (nome) => {
    pagina()
    await userEvent.click(screen.getByRole('link', { name: `Agendar ${nome.toLowerCase()}` }))
    const sel = screen.getByLabelText('Tratamento')
    expect(sel).toHaveValue(nome)
    expect(sel).toHaveFocus()
  })

  it('depois de um pedido simulado, escolher outro cartão volta ao formulário com o novo tratamento', async () => {
    pagina()
    await userEvent.click(screen.getByRole('button', { name: 'Preencher com dados fictícios' }))
    await userEvent.click(screen.getByRole('button', { name: 'Simular pedido de avaliação' }))
    expect(screen.getByRole('status')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Agendar canal' }))
    expect(screen.getByLabelText('Tratamento')).toHaveValue('Canal')
  })

  it('sem placeholders, WhatsApp fictício, CRO, convênios ou depoimentos', () => {
    const { container } = pagina()
    const txt = container.textContent ?? ''
    expect(txt).not.toMatch(/\[[^\]]*\]/)
    expect(txt).not.toMatch(/CRO|Convênio|depoimento|O que dizem|Antes e depois/i)
    expect(container.querySelector('a[href*="wa.me"]')).toBeNull()
    expect(screen.getAllByRole('link', { name: /painel da clínica/i }).length).toBeGreaterThan(0)
    expect(screen.getByText(/Clínica fictícia criada pela Feitiva/)).toBeInTheDocument()
  })
})

describe('envio real continua com o contrato antigo', () => {
  it('com envioReal pede CPF e consentimento', () => {
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    expect(screen.getByLabelText('CPF')).toBeInTheDocument()
    expect(screen.getByLabelText(/Concordo com o uso dos meus dados/)).toBeInTheDocument()
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Enviar pedido de avaliação' })) })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
