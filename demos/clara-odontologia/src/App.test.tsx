import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'

describe('App', () => {
  it('site público renderiza sem as variáveis do Supabase', () => {
    expect(import.meta.env.VITE_SUPABASE_URL).toBeUndefined()
    render(<MemoryRouter initialEntries={['/privacidade']}><App /></MemoryRouter>)
    expect(screen.getAllByRole('heading').length).toBeGreaterThan(0)
  })
})
