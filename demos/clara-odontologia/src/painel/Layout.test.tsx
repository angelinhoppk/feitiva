import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Layout } from './Layout'
import { Login } from './Login'
import { supabase } from '../lib/supabase'

vi.mock('../lib/supabase', () => ({ supabase: { auth: { signOut: vi.fn() } } }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

const MIN = 60_000

test('sai_apos_30_minutos_sem_uso', () => {
  render(<MemoryRouter><Layout /></MemoryRouter>)
  act(() => { vi.advanceTimersByTime(29 * MIN) })
  fireEvent.pointerDown(window)
  act(() => { vi.advanceTimersByTime(29 * MIN) })
  fireEvent.keyDown(window)
  act(() => { vi.advanceTimersByTime(29 * MIN) })
  expect(supabase.auth.signOut).not.toHaveBeenCalled()
  act(() => { vi.advanceTimersByTime(1 * MIN) })
  expect(supabase.auth.signOut).toHaveBeenCalledTimes(1)
})

test('login_avisa_do_tempo_de_sessao', () => {
  render(<MemoryRouter><Login /></MemoryRouter>)
  expect(screen.getByText('Por segurança, a sessão encerra após 30 minutos sem uso.')).toBeTruthy()
})
