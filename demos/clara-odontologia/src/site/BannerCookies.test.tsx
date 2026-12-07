import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { BannerCookies } from './BannerCookies'
import { abrirPreferencias, lerConsentimento, registrarScript } from '../lib/consentimento'

const renderizar = () => render(<MemoryRouter><BannerCookies /></MemoryRouter>)
const n = (src: string) => document.querySelectorAll(`script[src="${src}"]`).length

beforeEach(() => {
  localStorage.clear()
  document.head.innerHTML = ''
})

describe('BannerCookies', () => {
  it('recusa_nao_injeta_scripts', async () => {
    renderizar()
    registrarScript('estatistica', 'https://x/a.js')
    await userEvent.click(screen.getByRole('button', { name: 'Recusar' }))
    expect(n('https://x/a.js')).toBe(0)
    registrarScript('estatistica', 'https://x/a.js')
    expect(n('https://x/a.js')).toBe(0)
    expect(screen.queryByRole('button', { name: 'Recusar' })).toBeNull()
  })

  it('aceitar todos injeta 1 vez', async () => {
    renderizar()
    registrarScript('marketing', 'https://x/b.js')
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar todos' }))
    registrarScript('marketing', 'https://x/b.js')
    expect(n('https://x/b.js')).toBe(1)
  })

  it('versão antiga faz o banner aparecer', () => {
    localStorage.setItem(
      'clara_consent',
      JSON.stringify({ versao: '2000-01-01', escolhas: { necessarios: true, estatistica: true, marketing: true }, em: 'x' }),
    )
    renderizar()
    expect(screen.getByRole('button', { name: 'Aceitar todos' })).toBeTruthy()
  })

  it('versão atual esconde o banner e abrirPreferencias reabre preenchido', async () => {
    localStorage.setItem(
      'clara_consent',
      JSON.stringify({ versao: '2026-12-06', escolhas: { necessarios: true, estatistica: true, marketing: false }, em: 'x' }),
    )
    renderizar()
    expect(screen.queryByRole('button', { name: 'Aceitar todos' })).toBeNull()
    abrirPreferencias()
    expect(((await screen.findByLabelText('Estatística')) as HTMLInputElement).checked).toBe(true)
    expect((screen.getByLabelText('Marketing') as HTMLInputElement).checked).toBe(false)
  })

  it('personalizar: só estatística', async () => {
    renderizar()
    await userEvent.click(screen.getByRole('button', { name: 'Personalizar' }))
    expect((screen.getByLabelText('Necessários') as HTMLInputElement).disabled).toBe(true)
    await userEvent.click(screen.getByLabelText('Estatística'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }))
    expect(lerConsentimento()?.escolhas).toEqual({ necessarios: true, estatistica: true, marketing: false })
  })
})
