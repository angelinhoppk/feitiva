import { beforeEach, describe, expect, it, vi } from 'vitest'
import { lerConsentimento, registrarScript, salvarConsentimento, VERSAO_COOKIES } from './consentimento'

const n = (src: string) => document.querySelectorAll(`script[src="${src}"]`).length

beforeEach(() => {
  localStorage.clear()
  document.head.innerHTML = ''
  vi.restoreAllMocks()
})

describe('consentimento', () => {
  it('sem consentimento fica na fila e injeta ao aceitar, sem duplicar', () => {
    registrarScript('estatistica', 'https://x/fila.js')
    expect(n('https://x/fila.js')).toBe(0)
    salvarConsentimento({ necessarios: true, estatistica: true, marketing: false })
    registrarScript('estatistica', 'https://x/fila.js')
    expect(n('https://x/fila.js')).toBe(1)
    expect(document.querySelector('script[src="https://x/fila.js"]')?.getAttribute('data-categoria')).toBe('estatistica')
  })

  it('categoria negada não injeta', () => {
    salvarConsentimento({ necessarios: true, estatistica: true, marketing: false })
    registrarScript('marketing', 'https://x/m.js')
    expect(n('https://x/m.js')).toBe(0)
  })

  it('storage que lança vira "sem consentimento"', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado')
    })
    expect(lerConsentimento()).toBeNull()
    expect(() => salvarConsentimento({ necessarios: true, estatistica: true, marketing: true })).not.toThrow()
  })

  it('salva a versão atual', () => {
    salvarConsentimento({ necessarios: true, estatistica: false, marketing: false })
    expect(lerConsentimento()?.versao).toBe(VERSAO_COOKIES)
  })
})
