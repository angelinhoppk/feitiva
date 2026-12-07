import { describe, expect, it } from 'vitest'
import { FERIADOS, diaBloqueado, formatarData, formatarMoeda, hojeSP } from './datas'

const agora = new Date('2026-12-06T02:50:00Z') // sáb 05/12 23:50 em SP

describe('datas', () => {
  it('virada_utc_nao_muda_dia', () => {
    expect(hojeSP(agora)).toBe('2026-12-05')
  })
  it('diaBloqueado', () => {
    expect(diaBloqueado('2026-12-06', agora)).toBe('domingo')
    expect(diaBloqueado('2026-12-04', agora)).toBe('passado')
    expect(diaBloqueado('2026-12-25', agora)).toBe('feriado')
    expect(diaBloqueado('2026-12-07', agora)).toBe(false)
  })
  it('passado vence domingo', () => {
    expect(diaBloqueado('2026-11-29', agora)).toBe('passado')
  })
  it('domingo vence feriado', () => {
    expect(diaBloqueado('2027-11-15', agora)).toBe('feriado') // segunda
    expect(diaBloqueado('2026-11-15', new Date('2026-11-01T12:00:00Z'))).toBe('domingo') // feriado num domingo
    expect(diaBloqueado('2027-01-01', agora)).toBe('feriado')
  })
  it('feriados móveis', () => {
    expect(FERIADOS['2026-12-25']).toBe('Natal')
    expect(FERIADOS['2026-04-03']).toBe('Sexta-feira Santa')
    expect(FERIADOS['2027-05-27']).toBe('Corpus Christi')
  })
  it('formatarData', () => {
    expect(formatarData('2026-12-07')).toBe('seg, 07/12/2026')
    expect(formatarData('2026-12-05')).toBe('sáb, 05/12/2026')
  })
  it('formatarMoeda', () => {
    expect(formatarMoeda(124000)).toBe('R$ 1.240,00')
  })
})
