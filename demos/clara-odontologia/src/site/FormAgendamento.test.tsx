import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { FormAgendamento } from './FormAgendamento'

const montagens = vi.hoisted(() => ({ n: 0 }))
vi.mock('./Turnstile', async () => {
  const { useEffect } = await import('react')
  return { Turnstile: ({ onToken }: { onToken: (t: string) => void }) => { useEffect(() => { onToken(`tok${++montagens.n}`) }, [onToken]); return null } }
})

const resposta = (corpo: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(corpo), { status }))
const fetchMock = vi.fn()

async function preencher({ cpf = '529.982.247-25', dia = '2027-03-01', consentir = true } = {}) {
  await userEvent.type(screen.getByLabelText('Seu nome'), 'Maria Silva')
  await userEvent.type(screen.getByLabelText('CPF'), cpf)
  await userEvent.type(screen.getByLabelText('E-mail'), 'maria@exemplo.com')
  await userEvent.type(screen.getByLabelText('WhatsApp'), '11912345678')
  fireEvent.change(screen.getByLabelText('Dia preferido'), { target: { value: dia } })
  if (consentir) await userEvent.click(screen.getByLabelText(/Concordo com o uso dos meus dados/))
}
const enviar = () => screen.getByRole('button', { name: /Enviar pedido de avaliação|Enviando…/ })

beforeEach(() => {
  fetchMock.mockReset()
  montagens.n = 0
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_FUNCTIONS_URL', 'https://f.test')
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('FormAgendamento (envio real, contrato da Edge Function preservado)', () => {
  it('botao_trava_apos_clique', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher()
    await userEvent.dblClick(enviar())
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(enviar()).toBeDisabled()
    expect(enviar()).toHaveTextContent('Enviando…')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://f.test/solicitar-agendamento')
    const corpo = JSON.parse(init.body)
    expect(corpo).toMatchObject({ nome: 'Maria Silva', cpf: '52998224725', telefone: '5511912345678', dia: '2027-03-01', periodo: 'manha', tratamento: 'Avaliação', turnstileToken: 'tok1', site_url: '' })
    expect(corpo.consentimento).toMatchObject({ versao: 'form-2026-12-06' })
  })

  it('retry reusa a mesma chave', async () => {
    fetchMock.mockRejectedValueOnce(new Error('rede')).mockReturnValueOnce(resposta({ ok: true }))
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher()
    await userEvent.click(enviar())
    expect(await screen.findByText('Não foi possível enviar agora. Tente de novo.')).toBeInTheDocument()
    expect(enviar()).toBeEnabled()
    await userEvent.click(enviar())
    expect(await screen.findByText('Pedido enviado! A clínica confirma o horário pelo WhatsApp.')).toBeInTheDocument()
    const chaves = fetchMock.mock.calls.map(([, i]) => JSON.parse(i.body).chave)
    expect(chaves[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(chaves[1]).toBe(chaves[0])
    const tokens = fetchMock.mock.calls.map(([, i]) => JSON.parse(i.body).turnstileToken)
    expect(tokens).toEqual(['tok1', 'tok2'])
  })

  it('CPF inválido não envia', async () => {
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher({ cpf: '111.111.111-11' })
    await userEvent.click(enviar())
    expect(screen.getByText('CPF inválido')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sem consentimento o botão fica desabilitado', async () => {
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher({ consentir: false })
    expect(enviar()).toBeDisabled()
  })

  it('domingo é recusado', async () => {
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher({ dia: '2027-03-07' })
    await userEvent.click(enviar())
    expect(screen.getByText('Não atendemos aos domingos')).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pedido_aberto', async () => {
    fetchMock.mockReturnValue(resposta({ ok: false, motivo: 'pedido_aberto' }))
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher()
    await userEvent.click(enviar())
    expect(await screen.findByText('Você já tem um pedido aguardando confirmação. Vamos te chamar no WhatsApp.')).toBeInTheDocument()
  })

  it('HTTP 500 mostra erro genérico e reabilita', async () => {
    fetchMock.mockReturnValue(resposta({}, 500))
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher()
    await userEvent.click(enviar())
    expect(await screen.findByText('Não foi possível enviar agora. Tente de novo.')).toBeInTheDocument()
    expect(enviar()).toBeEnabled()
  })

  it.each([
    ['limite_telefone', 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.'],
    ['limite_ip', 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.'],
    ['dia_bloqueado', 'Esse dia não está disponível. Escolha outro.'],
    ['dados_invalidos', 'Confira os dados e tente de novo.'],
    ['captcha_invalido', 'Não conseguimos confirmar que você não é um robô. Recarregue a página.'],
  ])('motivo %s', async (motivo, texto) => {
    fetchMock.mockReturnValue(resposta({ ok: false, motivo }))
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher()
    await userEvent.click(enviar())
    expect(await screen.findByText(texto)).toBeInTheDocument()
  })

  it('erros na cor da paleta (#A52D35)', async () => {
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    await preencher({ cpf: '111.111.111-11' })
    await userEvent.click(enviar())
    expect(screen.getByText('CPF inválido')).toHaveStyle({ color: '#A52D35' })
  })

  it('produção sem env não envia, mostra erro genérico e loga uma vez', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('PROD', true)
    vi.stubEnv('VITE_FUNCTIONS_URL', '')
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'chave')
    const { rerender } = render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    rerender(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível enviar agora. Tente de novo.')
    await preencher()
    await userEvent.click(enviar())
    expect(fetchMock).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledTimes(1)
    log.mockRestore()
  })
})

describe('demo aberta', () => {
  afterEach(() => vi.unstubAllEnvs())
  it('avisa para usar dados fictícios', async () => {
    vi.stubEnv('VITE_DEMO_ABERTA', 'true')
    render(<MemoryRouter><FormAgendamento envioReal /></MemoryRouter>)
    expect(await screen.findByText(/use dados fictícios/)).toBeTruthy()
  })
})
