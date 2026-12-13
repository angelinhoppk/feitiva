import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { tituloDaTela, useTitulo } from './titulo'

const ITENS = [
  ['/painel', 'Início'],
  ['/painel/agenda', 'Agenda'],
  ['/painel/pacientes', 'Pacientes'],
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

// Abaixo de 768 px a barra lateral vira uma barra compacta: marca, aviso fictício e botão Menu.
// O menu abre abaixo da barra (não é modal), fecha com Escape ou ao trocar de tela e devolve o foco ao botão.
const CSS = `
.cl-shell{font-family:Inter,system-ui,sans-serif;color:#1B1C1E;background:#F6F7F4;display:flex;min-height:100vh}
.cl-aside{flex:0 0 240px;background:#FFFFFF;border-right:1px solid #D6DEDA;padding:24px 16px;box-sizing:border-box;display:flex;flex-direction:column;gap:4px}
.cl-barra{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 12px 24px}
.cl-marca{display:flex;align-items:baseline;gap:6px;text-decoration:none;color:#1B1C1E}
.cl-menu-btn{display:none}
.cl-aviso-curto{display:none}
.cl-menu{display:flex;flex-direction:column;gap:4px;flex:1}
.cl-nav{display:flex;flex-direction:column;gap:4px}
.cl-nav a{text-decoration:none;padding:12px;border-radius:10px;font-size:15px;color:#1B1C1E}
.cl-nav a[aria-current="page"]{background:#E3F1ED;color:#155B54;font-weight:600}
.cl-rodape{margin-top:auto;padding:16px 12px 0;border-top:1px solid #D6DEDA;font-size:13px;color:#52605D;line-height:1.7}
.cl-rodape a{color:#155B54;font-weight:600}
.cl-main{flex:1 1 auto;min-width:0;padding:32px;box-sizing:border-box;display:flex;flex-direction:column;gap:24px}
@media (max-width:767px){
  .cl-shell{flex-direction:column}
  .cl-aside{flex:none;border-right:0;border-bottom:1px solid #D6DEDA;padding:10px 16px;position:sticky;top:0;z-index:20}
  .cl-barra{padding:0}
  .cl-menu-btn{display:inline-flex;align-items:center;gap:8px;font:inherit;font-size:14px;font-weight:600;color:#155B54;background:#FFFFFF;border:1px solid #155B54;border-radius:10px;padding:0 14px;min-height:44px;cursor:pointer}
  .cl-aviso-curto{display:block;font-size:12px;color:#52605D;margin:2px 0 0}
  .cl-menu{display:none;padding-top:8px}
  .cl-menu.aberto{display:flex}
  .cl-nav a{padding:12px 10px}
  .cl-rodape{margin-top:8px;padding:12px 10px 4px}
  .cl-main{padding:20px 16px}
}
@media (prefers-reduced-motion:no-preference){.cl-nav a{transition:background .15s}}
`

const icons = [
  'M3 10L12 3l9 7v11H3z M9 21v-8h6v8',
  'M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2 M8 17h2',
  'M16 21v-2a6 6 0 0 0-12 0v2 M10 3a4 4 0 1 0 .01 0 M17 4q6 4 0 8 M18 15q4 1 4 6',
  'M3 5h18v15H3z M3 10h18 M7 15h4',
  'M3 21h18 M6 17v-6 M12 17V4 M18 17V8'
]
export function Layout() {
  useSaidaPorInatividade()
  const { pathname } = useLocation()
  const [aberto, setAberto] = useState(false)
  const botao = useRef<HTMLButtonElement>(null)
  useTitulo(tituloDaTela(pathname))

  // trocar de tela fecha o menu compacto
  useEffect(() => { setAberto(false) }, [pathname])
  useEffect(() => {
    if (!aberto) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setAberto(false); botao.current?.focus() } }
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [aberto])

  return (
    <div className="cl-shell">
      <style>{CSS}</style>
      <aside className="cl-aside" aria-label="Menu do painel">
        <div className="cl-barra">
          <div>
            <Link to="/painel" className="cl-marca" aria-label="Painel da Clara, início">
              <span style={{ fontFamily: 'Fraunces, serif', fontSize: 22, fontWeight: 600 }}>Clara</span>
              <span style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#52605D' }}>Painel</span>
            </Link>
            {DEMO_ABERTA && <p className="cl-aviso-curto">Demonstração · dados fictícios</p>}
          </div>
          <button ref={botao} type="button" className="cl-menu-btn" aria-expanded={aberto} aria-controls="cl-menu" onClick={() => setAberto(a => !a)}>
            <span aria-hidden="true">{aberto ? '✕' : '☰'}</span>{aberto ? 'Fechar' : 'Menu'}
          </button>
        </div>
        <div id="cl-menu" className={`cl-menu${aberto ? ' aberto' : ''}`}>
          <nav className="cl-nav" aria-label="Telas do painel">
            {ITENS.map(([to, rotulo],i) => (
              <NavLink key={to} to={to} end={to === '/painel'}><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6"><path d={icons[i]}/></svg>{rotulo}</NavLink>
            ))}
          </nav>
          <div className="cl-rodape">
            Dra. Clara Ribeiro (fictícia)<br />
            {DEMO_ABERTA && <>Demonstração · dados fictícios<br /></>}
            <Link to="/">Ver o site da clínica</Link><br />
            Feito por <a href="https://feitiva.com.br/"><span aria-hidden="true" style={{ color: '#B5651A' }}>F. </span>Feitiva</a>
            {!DEMO_ABERTA && (
              <><br /><button type="button" onClick={() => supabase.auth.signOut()}
                style={{ font: 'inherit', marginTop: 8, background: 'none', border: 0, padding: 0, color: '#155B54', fontWeight: 600, cursor: 'pointer', minHeight: 24 }}>Sair</button></>
            )}
          </div>
        </div>
      </aside>
      <main className="cl-main">
        <Outlet />
      </main>
    </div>
  )
}
