import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Agenda } from './Agenda'
import { carregarMes } from './dadosAgenda'
import { confirmarPedido, marcarStatus, remarcar } from './agendaAcoes'

vi.mock('./dadosAgenda', () => ({ carregarMes: vi.fn() }))
vi.mock('./agendaAcoes', async (orig) => ({
  ...(await orig<typeof import('./agendaAcoes')>()),
  confirmarPedido: vi.fn(),
  remarcar: vi.fn(),
  marcarStatus: vi.fn(),
}))
vi.mock('../lib/supabase', () => ({ supabase: {} }))

const dados = {
  consultas: [
    { id: 'c2', inicio: '2026-12-08T14:00:00-03:00', fim: '2026-12-08T15:00:00-03:00', status: 'agendado' as const, nome: 'Beatriz Souza', procedimento: 'Avaliação' },
    { id: 'c1', inicio: '2026-12-08T09:00:00-03:00', fim: '2026-12-08T10:00:00-03:00', status: 'confirmado' as const, nome: 'João Pedro Lima', procedimento: 'Canal' },
    { id: 'c3', inicio: '2026-12-09T09:00:00-03:00', fim: '2026-12-09T10:00:00-03:00', status: 'agendado' as const, nome: 'Outro Dia', procedimento: 'Limpeza' },
    { id: 'c4', inicio: '2026-12-08T16:00:00-03:00', fim: '2026-12-08T17:00:00-03:00', status: 'faltou' as const, nome: 'Gabriela Pires', procedimento: 'Alinhadores' },
    { id: 'c5', inicio: '2026-12-08T17:00:00-03:00', fim: '2026-12-08T18:00:00-03:00', status: 'cancelado' as const, nome: 'Thiago Barros', procedimento: 'Restauração' },
    { id: 'c6', inicio: '2026-12-08T08:00:00-03:00', fim: '2026-12-08T08:30:00-03:00', status: 'finalizado' as const, nome: 'Helena Martins', procedimento: 'Prevenção' },
  ],
  pedidosAbertos: [{ id: 'p1', nome: 'Ana Paula Rocha', dia: '2026-12-08', periodo: 'manha', tratamento: 'Avaliação' }],
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-07T12:00:00-03:00'))
  vi.mocked(carregarMes).mockResolvedValue(dados)
  vi.spyOn(window, 'open').mockReturnValue(null)
})
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

const renderizar = (url = '/painel/agenda') => render(<MemoryRouter initialEntries={[url]}><Agenda /></MemoryRouter>)

const abrirDia8 = async () => {
  renderizar()
  await userEvent.click(await screen.findByRole('button', { name: /^8 de dezembro/ }))
  return screen.getByRole('complementary', { name: 'Dia selecionado' })
}

test('mostra o mês com fechados e contagens', async () => {
  renderizar()
  expect(await screen.findByRole('heading', { name: 'Dezembro 2026' })).toBeTruthy()
  expect(screen.getByRole('button', { name: /^25 de dezembro/ }).textContent).toContain('Natal')
  expect(screen.getByRole('button', { name: /^6 de dezembro/ }).textContent).toContain('Fechado')
  expect(screen.getByRole('button', { name: /^8 de dezembro, 3 consultas/ })).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Próximo mês' }))
  expect(await screen.findByRole('heading', { name: 'Janeiro 2027' })).toBeTruthy()
  expect(carregarMes).toHaveBeenLastCalledWith(2027, 1)
})

test('clicar_num_dia_lista_consultas_ordenadas_por_hora', async () => {
  const lado = await abrirDia8()
  const nomes = within(lado).getAllByText(/João Pedro Lima|Beatriz Souza/).map(e => e.textContent)
  expect(nomes).toEqual(['João Pedro Lima', 'Beatriz Souza'])
  expect(within(lado).queryByText('Outro Dia')).toBeNull()
  expect(within(lado).getByText('Ana Paula Rocha')).toBeTruthy()
})

const confirmarHorario = async (lado: HTMLElement, data?: string) => {
  await userEvent.click(within(lado).getByRole('button', { name: /^Confirmar horário do pedido de/ }))
  if (data) {
    const campo = within(lado).getByLabelText('Data')
    await userEvent.clear(campo)
    await userEvent.type(campo, data)
  }
  const hora = within(lado).getByLabelText('Início')
  await userEvent.clear(hora)
  await userEvent.type(hora, '11:00')
  await userEvent.click(within(lado).getByRole('button', { name: 'Confirmar e enviar WhatsApp' }))
}

test('confirmar_conflito_mostra_alerta', async () => {
  vi.mocked(confirmarPedido).mockResolvedValue({ ok: false, motivo: 'conflito' })
  const lado = await abrirDia8()
  await confirmarHorario(lado)
  const alerta = await screen.findByRole('alert')
  expect(alerta.textContent).toBe('Já existe consulta nesse horário')
  expect(alerta.style.color).toBe('rgb(165, 45, 53)')
  expect(confirmarPedido).toHaveBeenCalledWith('p1', '2026-12-08T11:00:00-03:00', '2026-12-08T15:00:00.000Z')
  expect(window.open).not.toHaveBeenCalled()
  expect(screen.queryByText('Salvo')).toBeNull()
})

test('confirmar_duas_vezes_nao_abre_whatsapp_de_novo', async () => {
  vi.mocked(confirmarPedido)
    .mockResolvedValueOnce({ ok: true, whatsapp: 'https://wa.me/55?text=x' })
    .mockResolvedValueOnce({ ok: false, motivo: 'ja_confirmado' })
  const lado = await abrirDia8()
  await confirmarHorario(lado)
  expect(window.open).not.toHaveBeenCalled()
  const link = screen.getByRole('link', { name: 'Abrir WhatsApp' })
  expect(link.getAttribute('href')).toBe('https://wa.me/55?text=x')
  expect(link.getAttribute('target')).toBe('_blank')
  await confirmarHorario(await screen.findByRole('complementary', { name: 'Dia selecionado' }))
  expect(await screen.findByText('Este pedido já foi confirmado.')).toBeTruthy()
  expect(screen.queryByText('Salvo')).toBeNull()
  expect(screen.getByRole('link', { name: 'Abrir WhatsApp' })).toBeTruthy() // continua até fechar ou trocar de dia
  await userEvent.click(screen.getByRole('button', { name: /^9 de dezembro/ }))
  expect(screen.queryByRole('link', { name: 'Abrir WhatsApp' })).toBeNull()
})

test('falha_ao_carregar_mostra_erro_e_tenta_de_novo', async () => {
  vi.mocked(carregarMes).mockRejectedValueOnce(new Error('x'))
  renderizar()
  expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível carregar.')
  expect(screen.queryByRole('button', { name: /^8 de dezembro/ })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
  expect(await screen.findByRole('button', { name: /^8 de dezembro, 3 consultas/ })).toBeTruthy()
})

test('remarcar_pede_data_e_hora_e_mantem_duracao', async () => {
  vi.mocked(remarcar).mockResolvedValue({ ok: true, consultaId: 'c9' })
  const lado = await abrirDia8()
  const joao = within(lado).getByText('João Pedro Lima').closest('li')!
  await userEvent.click(within(joao).getByRole('button', { name: /^Remarcar consulta de/ }))
  const data = within(joao).getByLabelText('Nova data') as HTMLInputElement
  expect(data.value).toBe('2026-12-08')
  await userEvent.clear(data)
  await userEvent.type(data, '2026-12-10')
  await userEvent.type(within(joao).getByLabelText('Novo horário'), '16:30')
  await userEvent.click(within(joao).getByRole('button', { name: 'Salvar' }))
  expect(remarcar).toHaveBeenCalledWith('c1', '2026-12-10T16:30:00-03:00', '2026-12-10T20:30:00.000Z')
  expect(await screen.findByText('Salvo')).toBeTruthy()
})

test('faltou_e_cancelar_atualizam_status', async () => {
  vi.mocked(marcarStatus).mockResolvedValue(undefined)
  const lado = await abrirDia8()
  const bia = within(lado).getByText('Beatriz Souza').closest('li')!
  await userEvent.click(within(bia).getByRole('button', { name: /^Marcar falta de/ }))
  await userEvent.click(within(bia).getByRole('button', { name: 'Voltar' }))
  expect(within(bia).queryByText('Confirmar alteração')).toBeNull()
  await userEvent.click(within(bia).getByRole('button', { name: /^Marcar falta de/ }))
  await userEvent.click(within(bia).getByRole('button', { name: 'Confirmar alteração' }))
  expect(marcarStatus).toHaveBeenCalledWith('c2', 'faltou')
  await userEvent.click(within(bia).getByRole('button', { name: /^Cancelar consulta de/ }))
  await userEvent.click(within(bia).getByRole('button', { name: 'Voltar' }))
  expect(within(bia).queryByText('Confirmar alteração')).toBeNull()
  await userEvent.click(within(bia).getByRole('button', { name: /^Cancelar consulta de/ }))
  await userEvent.click(within(bia).getByRole('button', { name: 'Confirmar alteração' }))
  expect(marcarStatus).toHaveBeenCalledWith('c2', 'cancelado')
  await userEvent.click(within(bia).getByRole('button', { name: /^Confirmar consulta de/ }))
  expect(marcarStatus).toHaveBeenCalledWith('c2', 'confirmado')
})

test('so_remarcar_para_faltou_e_cancelado_nada_para_finalizado', async () => {
  const lado = await abrirDia8()
  const botoes = (nome: string) => within(within(lado).getByText(nome).closest('li')!).queryAllByRole('button').map(b => b.textContent)
  expect(botoes('Gabriela Pires')).toEqual(['Remarcar'])
  expect(botoes('Thiago Barros')).toEqual(['Remarcar'])
  expect(botoes('Helena Martins')).toEqual([])
  expect(botoes('Beatriz Souza')).toEqual(['Confirmar', 'Remarcar', 'Faltou', 'Cancelar'])
})

test('sem_botoes_nao_construidos', async () => {
  renderizar()
  await screen.findByRole('heading', { name: 'Dezembro 2026' })
  for (const nome of ['Dia', 'Semana', '+ Agendar', '+ Agendar neste dia']) expect(screen.queryByRole('button', { name: nome })).toBeNull()
})

test('dia_na_url_seleciona_o_dia_e_o_mes', async () => {
  renderizar('/painel/agenda?dia=2027-01-05')
  expect(await screen.findByRole('heading', { name: 'Janeiro 2027' })).toBeTruthy()
  expect(carregarMes).toHaveBeenLastCalledWith(2027, 1)
  expect(screen.getByRole('heading', { name: 'Terça, 5 de janeiro' })).toBeTruthy()
})

test('confirmar_pedido_em_outro_dia', async () => {
  vi.mocked(confirmarPedido).mockResolvedValue({ ok: true, whatsapp: 'https://wa.me/55?text=x' })
  const lado = await abrirDia8()
  await userEvent.click(within(lado).getByRole('button', { name: /^Confirmar horário do pedido de/ }))
  const data = within(lado).getByLabelText('Data') as HTMLInputElement
  expect(data.value).toBe('2026-12-08')
  expect(data.min).toBe('2026-12-07')
  await userEvent.clear(data)
  await userEvent.type(data, '2026-12-13') // domingo
  expect(within(lado).getByText('Não atendemos aos domingos')).toBeTruthy()
  expect((within(lado).getByRole('button', { name: 'Confirmar e enviar WhatsApp' }) as HTMLButtonElement).disabled).toBe(true)
  await userEvent.clear(data)
  await userEvent.type(data, '2026-12-25')
  expect(within(lado).getByText('Não atendemos em feriados')).toBeTruthy()
  await userEvent.clear(data)
  await userEvent.type(data, '2026-12-14')
  await userEvent.click(within(lado).getByRole('button', { name: 'Confirmar e enviar WhatsApp' }))
  expect(confirmarPedido).toHaveBeenCalledWith('p1', '2026-12-14T09:00:00-03:00', '2026-12-14T13:00:00.000Z')
})

test('ignora dia impossível sem quebrar o calendário',async()=>{
  renderizar('/painel/agenda?dia=2026-13-40')
  expect(await screen.findByRole('heading',{name:'Dezembro 2026'})).toBeTruthy()
})
test('remarcação impede domingo e permite voltar sem gravar',async()=>{
  const lado=await abrirDia8()
  const linha=within(lado).getByText('João Pedro Lima').closest('li')!
  expect(within(linha).queryByRole('button',{name:/^Confirmar consulta/})).toBeNull()
  await userEvent.click(within(linha).getByRole('button',{name:/^Remarcar consulta/}))
  const data=within(linha).getByLabelText('Nova data')
  await userEvent.clear(data)
  await userEvent.type(data,'2026-12-13')
  expect((within(linha).getByRole('button',{name:'Salvar'}) as HTMLButtonElement).disabled).toBe(true)
  await userEvent.click(within(linha).getByRole('button',{name:'Voltar'}))
  expect(within(linha).queryByLabelText('Nova data')).toBeNull()
})
