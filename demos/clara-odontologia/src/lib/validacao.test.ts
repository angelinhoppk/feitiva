import { describe, it, expect } from 'vitest'
import { limparCpf, cpfValido, normalizarTelefone, emailValido } from './validacao'

describe('validacao', () => {
  it('cpf', () => {
    expect(cpfValido('529.982.247-25')).toBe(true)
    expect(cpfValido('52998224725')).toBe(true)
    expect(cpfValido('111.111.111-11')).toBe(false)
    expect(cpfValido('529.982.247-24')).toBe(false)
    expect(limparCpf('529.982.247-25')).toBe('52998224725')
  })
  it('telefone', () => {
    expect(normalizarTelefone('(11) 98123-4567')).toBe('5511981234567')
    expect(normalizarTelefone('+55 11 98123 4567')).toBe('5511981234567')
    expect(normalizarTelefone('1234')).toBeNull()
  })
  it('email', () => {
    expect(emailValido('ana@outlook.com')).toBe(true)
    expect(emailValido('ana@')).toBe(false)
  })
})
