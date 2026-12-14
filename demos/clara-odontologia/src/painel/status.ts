import type { StatusConsulta } from './dadosInicio'

export const STATUS: Record<StatusConsulta, [string, string]> = {
  agendado: ['Agendado', '#285B84'],
  confirmado: ['Confirmado', '#246547'],
  aguardando: ['Aguardando', '#805500'],
  atendimento: ['Em atendimento', '#634A86'],
  finalizado: ['Finalizado', '#246547'],
  faltou: ['Faltou', '#58615F'],
  cancelado: ['Cancelado', '#58615F'],
}
