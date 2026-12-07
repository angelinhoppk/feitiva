import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'

vi.mock('../lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))
vi.mock('./sessao', () => ({ useSessao: () => ({ carregando: false, sessao: null }) }))
vi.mock('./Inicio', () => ({ Inicio: () => <p>tela inicio</p> }))

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

async function renderPainel() {
  const { default: Rotas } = await import('./Rotas')
  render(<MemoryRouter initialEntries={['/']}><Rotas /></MemoryRouter>)
}

test('demo aberta: painel abre sem login e sem botão Sair', async () => {
  vi.stubEnv('VITE_DEMO_ABERTA', 'true')
  await renderPainel()
  expect(await screen.findByText('tela inicio')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Sair' })).toBeNull()
})

test('sem a flag: sem sessão não mostra o painel', async () => {
  await renderPainel()
  expect(screen.queryByText('tela inicio')).toBeNull()
})
