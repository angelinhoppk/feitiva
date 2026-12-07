import { afterEach, expect, test, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { Turnstile } from './Turnstile'

afterEach(() => { vi.unstubAllEnvs(); delete window.turnstile })

const montar = () => {
  const renderizar = vi.fn(() => 'id')
  window.turnstile = { render: renderizar, remove: vi.fn() }
  render(<Turnstile onToken={() => {}} />)
  return renderizar
}

test('chave_de_teste_so_fora_de_producao', async () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  const renderizar = montar()
  await waitFor(() => expect(renderizar).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sitekey: '1x00000000000000000000AA' })))
})

test('producao_sem_chave_nao_renderiza', async () => {
  vi.stubEnv('PROD', true)
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  const renderizar = montar()
  await new Promise(r => setTimeout(r, 10))
  expect(renderizar).not.toHaveBeenCalled()
})
