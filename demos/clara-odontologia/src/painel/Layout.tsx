import { useEffect } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { supabase } from '../lib/supabase'

const ITENS = [
  ['/painel', 'Início'],
  ['/painel/agenda', 'Agenda'],
  ['/painel/pacientes', 'Pacientes'],
  ['/painel/orcamentos', 'Orçamentos'],
  ['/painel/financeiro', 'Financeiro'],
  ['/painel/relatorios', 'Relatórios'],
] as const

export function EmBreve() {
  return <p style={{ color: '#52605D' }}>Em breve</p>
}

const DEMO_ABERTA = import.meta.env.VITE_DEMO_ABERTA === 'true'
const INATIVIDADE = 30 * 60_000
const EVENTOS = ['pointerdown', 'pointermove', 'keydown', 'wheel'] as const

// 30 min sem mexer: encerra a sessão (RotaProtegida leva para o login)
function useSaidaPorInatividade() {
  useEffect(() => {
    if (DEMO_ABERTA) return
    let t = setTimeout(() => supabase.auth.signOut(), INATIVIDADE)
    const mexeu = () => { clearTimeout(t); t = setTimeout(() => supabase.auth.signOut(), INATIVIDADE) }
    EVENTOS.forEach(e => window.addEventListener(e, mexeu, { passive: true }))
    return () => { clearTimeout(t); EVENTOS.forEach(e => window.removeEventListener(e, mexeu)) }
  }, [])
}

export function Layout() {
  useSaidaPorInatividade()
  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', background: '#F6F7F4', display: 'flex', flexWrap: 'wrap', minHeight: '100vh' }}>
      <aside style={{ flex: '1 1 220px', maxWidth: 260, background: '#FFFFFF', borderRight: '1px solid #D6DEDA', padding: '24px 16px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ padding: '0 12px 24px', display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontFamily: 'Fraunces, serif', fontSize: 22, fontWeight: 600 }}>Clara</span>
          <span style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#52605D' }}>Painel</span>
        </div>
        <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {ITENS.map(([to, rotulo]) => (
            <NavLink key={to} to={to} end={to === '/painel'}
              style={({ isActive }) => ({ textDecoration: 'none', padding: 12, borderRadius: 10, fontSize: 15, background: isActive ? '#E3F1ED' : 'transparent', color: isActive ? '#155B54' : '#1B1C1E', fontWeight: isActive ? 600 : 400 })}>
              {rotulo}
            </NavLink>
          ))}
        </nav>
        <div style={{ marginTop: 'auto', padding: '16px 12px 0', borderTop: '1px solid #D6DEDA', fontSize: 13, color: '#52605D' }}>
          Dra. Clara Ribeiro<br />
          Feito por <span style={{ color: '#E0891F', fontWeight: 600 }}>F.</span> Feitiva<br />
          {DEMO_ABERTA ? <span>Demonstração · dados fictícios</span> : (
            <button type="button" onClick={() => supabase.auth.signOut()}
              style={{ font: 'inherit', marginTop: 8, background: 'none', border: 0, padding: 0, color: '#155B54', fontWeight: 600, cursor: 'pointer' }}>Sair</button>
          )}
        </div>
      </aside>
      <main style={{ flex: '999 1 560px', minWidth: 0, padding: 32, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <Outlet />
      </main>
    </div>
  )
}
