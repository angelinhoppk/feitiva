import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'

const planos = [
  { nome: 'Landing', texto: 'Uma página com seus tratamentos e o pedido de avaliação.', to: '/landing' },
  { nome: 'Institucional', texto: 'Site completo: tratamentos, dentista, convênios, depoimentos e agendamento.', to: '/' },
  { nome: 'Site com painel', texto: 'Tudo do institucional + painel com agenda do mês, ficha com odontograma, orçamento e financeiro.', to: '/painel', destaque: true },
]

const card = (destaque?: boolean): CSSProperties => ({ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, background: '#FFFFFF', border: `${destaque ? 2 : 1}px solid ${destaque ? '#155B54' : '#D6DEDA'}`, borderRadius: 16, padding: 28 })

export function Vitrine() {
  return (
    <main style={{ minHeight: '100vh', boxSizing: 'border-box', padding: '72px 24px 32px', fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', background: '#F6F7F4' }}>
      <div style={{ maxWidth: 1100, margin: '0 auto' }}>
        <h1 style={{ margin: '0 0 40px', fontFamily: 'Fraunces, serif', fontWeight: 400, fontSize: 'clamp(32px, 6vw, 48px)' }}>Escolha o site da sua clínica</h1>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 24 }}>
          {planos.map((p) => (
            <article key={p.nome} style={card(p.destaque)}>
              {p.destaque && <span style={{ alignSelf: 'flex-start', background: '#155B54', color: '#FFFFFF', borderRadius: 999, padding: '4px 12px', fontSize: 13, fontWeight: 600 }}>Mais completo</span>}
              <h2 style={{ margin: 0, fontFamily: 'Fraunces, serif', fontWeight: 400, fontSize: 28 }}>{p.nome}</h2>
              <p style={{ margin: 0, color: '#52605D', fontSize: 16, lineHeight: 1.6, flexGrow: 1 }}>{p.texto}</p>
              <p style={{ margin: 0, fontSize: 18 }}>Implantação <strong>[PREÇO]</strong></p>
              {p.destaque && <p style={{ margin: 0, fontSize: 20, fontWeight: 700, color: '#155B54' }}>+ [MENSALIDADE]/mês</p>}
              {p.destaque && <p style={{ margin: 0, fontSize: 14, color: '#52605D' }}>Login de demonstração fornecido na apresentação.</p>}
              <Link to={p.to} style={{ marginTop: 8, textAlign: 'center', background: '#155B54', color: '#FFFFFF', textDecoration: 'none', fontWeight: 600, padding: '14px 20px', borderRadius: 12 }}>Ver demo</Link>
            </article>
          ))}
        </div>
        <p style={{ margin: '56px 0 0', textAlign: 'center', fontSize: 14, color: '#52605D' }}>Feito por <span aria-hidden="true" style={{ color: '#E0891F', fontWeight: 700 }}>F. </span>Feitiva</p>
      </div>
    </main>
  )
}
