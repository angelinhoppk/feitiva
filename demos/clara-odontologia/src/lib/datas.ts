const TZ = 'America/Sao_Paulo'

export const FERIADOS: Record<string, string> = {
  '2026-01-01': 'Confraternização Universal',
  '2026-02-16': 'Carnaval',
  '2026-02-17': 'Carnaval',
  '2026-04-03': 'Sexta-feira Santa',
  '2026-04-21': 'Tiradentes',
  '2026-05-01': 'Dia do Trabalho',
  '2026-06-04': 'Corpus Christi',
  '2026-09-07': 'Independência do Brasil',
  '2026-10-12': 'Nossa Senhora Aparecida',
  '2026-11-02': 'Finados',
  '2026-11-15': 'Proclamação da República',
  '2026-11-20': 'Consciência Negra',
  '2026-12-25': 'Natal',
  '2027-01-01': 'Confraternização Universal',
  '2027-02-08': 'Carnaval',
  '2027-02-09': 'Carnaval',
  '2027-03-26': 'Sexta-feira Santa',
  '2027-04-21': 'Tiradentes',
  '2027-05-01': 'Dia do Trabalho',
  '2027-05-27': 'Corpus Christi',
  '2027-09-07': 'Independência do Brasil',
  '2027-10-12': 'Nossa Senhora Aparecida',
  '2027-11-02': 'Finados',
  '2027-11-15': 'Proclamação da República',
  '2027-11-20': 'Consciência Negra',
  '2027-12-25': 'Natal',
}

export function hojeSP(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(agora)
}

const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()

export function diaBloqueado(iso: string, agora: Date = new Date()): false | 'passado' | 'domingo' | 'feriado' {
  if (iso < hojeSP(agora)) return 'passado'
  if (diaSemana(iso) === 0) return 'domingo'
  if (iso in FERIADOS) return 'feriado'
  return false
}

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

export function formatarData(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${SEMANA[diaSemana(iso)]}, ${d}/${m}/${a}`
}

export function formatarMoeda(centavos: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(centavos / 100)
    .replace(/\s/g, ' ')
}

export function idadeEm(nascimento: string, dataIso: string): number {
  const [na, nm, nd] = nascimento.split('-').map(Number)
  const [a, m, d] = dataIso.split('-').map(Number)
  return a - na - (m < nm || (m === nm && d < nd) ? 1 : 0)
}
