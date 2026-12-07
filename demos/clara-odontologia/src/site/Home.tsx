import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { abrirPreferencias } from '../lib/consentimento'
import { FormAgendamento } from './FormAgendamento'
import { fotos, type Foto } from './fotos'

const WHATSAPP = `https://wa.me/${import.meta.env.VITE_WHATSAPP_CLINICA || '5511900000000'}`
const MAX: CSSProperties = { maxWidth: 1200, margin: '0 auto', padding: '72px 24px' }
const titulo = (size: number): CSSProperties => ({ margin: 0, fontFamily: 'Fraunces, serif', fontWeight: 400, fontSize: `clamp(${Math.round(size * 0.65)}px, 6vw, ${size}px)` })
const ph: CSSProperties = { background: '#E3F1ED', border: '1px dashed #9DBDB5', display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: '#52605D', fontSize: 13, padding: 16, boxSizing: 'border-box' }
const pilula: CSSProperties = { background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 999, padding: '10px 18px', fontSize: 15 }
const depoimento: CSSProperties = { margin: 0, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20, fontSize: 15, lineHeight: 1.6 }
const linkRodape: CSSProperties = { color: '#D6DEDA', fontSize: 14, background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer', textDecoration: 'underline' }

// Foto confirmada no Unsplash, ou bloco neutro com a descrição da foto pretendida.
function Img({ foto, alt, style }: { foto?: Foto; alt: string; style: CSSProperties }) {
  if (!foto) return <div className="ph" role="img" aria-label={alt} style={{ ...ph, ...style }}>{alt}</div>
  return <img src={foto.url} alt={alt} loading="lazy" style={{ ...style, objectFit: 'cover', display: 'block' }} />
}

const tratamentos: { nome: string; texto: string; alt: string; foto?: Foto }[] = [
  { nome: 'Limpeza', texto: 'Remoção de tártaro e orientação para o dia a dia.', alt: 'Foto ilustrativa: escova de dentes e sorriso' },
  { nome: 'Clareamento', texto: 'Em consultório ou caseiro, acompanhado pela dentista.', alt: 'Close do sorriso de uma mulher com dentes brancos', foto: fotos.clareamento },
  { nome: 'Implante', texto: 'Reposição de dentes com planejamento por etapas.', alt: 'Modelo de implante dentário com dentes', foto: fotos.implante },
  { nome: 'Alinhadores', texto: 'Aparelho transparente, com consultas de acompanhamento.', alt: 'Pessoa colocando um alinhador dental transparente', foto: fotos.alinhadores },
  { nome: 'Canal', texto: 'Tratamento para salvar o dente e acabar com a dor.', alt: 'Foto ilustrativa: dentista atendendo paciente' },
]

const navLink: CSSProperties = { color: '#1B1C1E', textDecoration: 'none' }
const botaoCheio: CSSProperties = { background: '#155B54', color: '#FFFFFF', textDecoration: 'none', fontWeight: 600 }

const navCompleta = [['tratamentos', 'Tratamentos'], ['dentista', 'A dentista'], ['convenios', 'Convênios'], ['contato', 'Contato']]

export function Cabecalho({ links = navCompleta.map(([id]) => id) }: { links?: string[] }) {
  return (
    <header style={{ background: '#FFFFFF', borderBottom: '1px solid #D6DEDA' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 24px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <a href="#" style={{ textDecoration: 'none', color: '#1B1C1E', display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontFamily: 'Fraunces, serif', fontSize: 26, fontWeight: 600 }}>Clara</span>
          <span style={{ fontSize: 13, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#52605D' }}>Odontologia</span>
        </a>
        <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 24, fontSize: 15 }}>
          {navCompleta.filter(([id]) => links.includes(id)).map(([id, nome]) => <a key={id} href={`#${id}`} style={navLink}>{nome}</a>)}
      </nav>
        <a href="#agendar" style={{ ...botaoCheio, padding: '12px 20px', borderRadius: 10, fontSize: 15 }}>Agendar avaliação</a>
      </div>
    </header>
  )
}

export function Hero() {
  return (
    <section style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center' }}>
      <div style={{ flex: '1 1 460px', minWidth: 0 }}>
        <p style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 600, color: '#155B54', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Consultório em [SEU BAIRRO]</p>
        <h1 style={{ ...titulo(60), lineHeight: 1.05 }}>Seu sorriso cuidado com calma e sem pressa.</h1>
        <p style={{ margin: '20px 0 32px', fontSize: 18, lineHeight: 1.6, color: '#52605D', maxWidth: 520 }}>Da limpeza ao implante, com uma dentista só acompanhando você do começo ao fim. Agende a sua avaliação pelo site em um minuto.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <a href="#agendar" style={{ ...botaoCheio, padding: '16px 28px', borderRadius: 12, fontSize: 16 }}>Agendar avaliação</a>
          <a href={WHATSAPP} style={{ background: '#FFFFFF', color: '#155B54', textDecoration: 'none', padding: '16px 28px', borderRadius: 12, fontWeight: 600, fontSize: 16, border: '1px solid #D6DEDA' }}>Falar no WhatsApp</a>
        </div>
      </div>
      <Img foto={fotos.consultorio} alt="Consultório odontológico claro, com cadeira e equipamentos" style={{ flex: '1 1 440px', minWidth: 0, width: '100%', maxWidth: 560, height: 480, borderRadius: 24 }} />
    </section>
  )
}

export function Agendar() {
  return (
    <section id="agendar" style={{ background: '#FFFFFF', borderTop: '1px solid #D6DEDA' }}>
      <div style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48 }}>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <h2 style={{ ...titulo(44), marginBottom: 12 }}>Agende sua avaliação</h2>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: '#52605D' }}>Você escolhe o tratamento e o dia. A clínica confirma o horário pelo WhatsApp.</p>
        </div>
        <FormAgendamento />
      </div>
    </section>
  )
}

export function Rodape() {
  return (
    <>
      <footer id="contato" style={{ background: '#1B1C1E', color: '#D6DEDA' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto', padding: '48px 24px', display: 'flex', flexWrap: 'wrap', gap: 32, justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontFamily: 'Fraunces, serif', fontSize: 24, color: '#FFFFFF' }}>Clara Odontologia</div>
            <p style={{ margin: '8px 0 0', fontSize: 14 }}>[Endereço] · [Cidade]/SP</p>
            <p style={{ margin: '4px 0 0', fontSize: 14 }}>Seg a sex, [horário] · Sáb, [horário]</p>
            <p style={{ margin: '16px 0 0', fontSize: 14, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <Link to="/privacidade" style={{ color: '#D6DEDA' }}>Política de Privacidade</Link>
              <Link to="/cookies" style={{ color: '#D6DEDA' }}>Cookies</Link>
              <button type="button" onClick={abrirPreferencias} style={linkRodape}>Preferências de cookies</button>
            </p>
            <p style={{ margin: '12px 0 0', fontSize: 13 }}>
              Fotos: <a href="https://unsplash.com" style={{ color: '#D6DEDA' }}>Unsplash</a> ·{' '}
              {Object.values(fotos).map((f, i) => (
                <span key={f.link}>{i > 0 && ', '}<a href={f.link} style={{ color: '#D6DEDA' }}>{f.autor}</a></span>
              ))}
            </p>
          </div>
          <div className="ph" style={{ ...ph, flex: '0 1 420px', height: 160, borderRadius: 16 }}>Mapa do Google (embed no site final)</div>
        </div>
      </footer>

      <a href={WHATSAPP} aria-label="Falar no WhatsApp" style={{ position: 'fixed', right: 24, bottom: 24, width: 60, height: 60, borderRadius: '50%', background: '#155B54', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 6px 20px rgba(0,0,0,0.18)' }}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-12.5 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" /></svg>
      </a>
    </>
  )
}

export const estiloPagina: CSSProperties = { fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', background: '#F6F7F4' }

export function Tratamentos() {
  return (
    <section id="tratamentos" style={{ background: '#FFFFFF', borderTop: '1px solid #D6DEDA', borderBottom: '1px solid #D6DEDA' }}>
      <div style={MAX}>
        <h2 style={{ ...titulo(40), marginBottom: 8 }}>Tratamentos</h2>
        <p style={{ margin: '0 0 36px', color: '#52605D', fontSize: 17 }}>Escolha um e já marque a avaliação.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          {tratamentos.map((t) => (
            <div key={t.nome} style={{ border: '1px solid #D6DEDA', borderRadius: 16, overflow: 'hidden', background: '#F6F7F4', display: 'flex', flexDirection: 'column' }}>
              <Img foto={t.foto} alt={t.alt} style={{ width: '100%', height: 140, border: 0, borderRadius: 0 }} />
              <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6, flexGrow: 1 }}>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t.nome}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#52605D', flexGrow: 1 }}>{t.texto}</p>
                <a href="#agendar" style={{ marginTop: 8, fontSize: 14, fontWeight: 600 }}>Agendar →</a>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Landing() {
  return (
    <div style={estiloPagina}>
      <Cabecalho links={['tratamentos', 'contato']} />
      <Hero />
      <Tratamentos />
      <Agendar />
      <Rodape />
    </div>
  )
}

export function Home() {
  return (
    <div style={estiloPagina}>
      <Cabecalho />

      <Hero />

      <Tratamentos />

      <section style={MAX}>
        <h2 style={{ ...titulo(40), marginBottom: 32 }}>Antes e depois</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 24 }}>
          {[['Antes: foto de sorriso de paciente', 'Depois: resultado de clareamento'], ['Antes: foto de sorriso de paciente', 'Depois: resultado com alinhadores']].map(([a, d]) => (
            <div key={d} style={{ display: 'flex', gap: 8 }}>
              <Img alt={a} style={{ flex: 1, height: 220, borderRadius: 16 }} />
              <Img alt={d} style={{ flex: 1, height: 220, borderRadius: 16 }} />
            </div>
          ))}
        </div>
      </section>

      <section id="dentista" style={{ background: '#155B54', color: '#FFFFFF' }}>
        <div style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center' }}>
          <Img alt="Retrato da Dra. Clara Ribeiro, de jaleco" style={{ flex: '0 1 360px', width: '100%', height: 420, borderRadius: 24 }} />
          <div style={{ flex: '1 1 400px', minWidth: 0 }}>
            <p style={{ margin: '0 0 12px', fontSize: 14, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#CFE6DF' }}>Quem vai te atender</p>
            <h2 style={titulo(44)}>Dra. Clara Ribeiro</h2>
            <p style={{ margin: '8px 0 20px', color: '#CFE6DF' }}>CRO-SP [NÚMERO] · Clínica geral, estética e implantes</p>
            <p style={{ margin: 0, fontSize: 17, lineHeight: 1.7, maxWidth: 560 }}>[Texto curto da dentista: formação, há quanto tempo atende e como gosta de cuidar dos pacientes.]</p>
          </div>
        </div>
      </section>

      <section id="convenios" style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48 }}>
        <div style={{ flex: '1 1 380px', minWidth: 0 }}>
          <h2 style={{ ...titulo(36), marginBottom: 20 }}>Convênios aceitos</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {['[Convênio 1]', '[Convênio 2]', '[Convênio 3]', 'Particular'].map((c) => <span key={c} style={pilula}>{c}</span>)}
          </div>
        </div>
        <div style={{ flex: '1 1 480px', minWidth: 0 }}>
          <h2 style={{ ...titulo(36), marginBottom: 20 }}>O que dizem</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            {[1, 2].map((i) => (
              <blockquote key={i} style={depoimento}>[Depoimento real de paciente, com autorização]<footer style={{ marginTop: 12, color: '#52605D', fontSize: 14 }}>— [Nome], [bairro]</footer></blockquote>
            ))}
          </div>
        </div>
      </section>

      <Agendar />

      <Rodape />
    </div>
  )
}
