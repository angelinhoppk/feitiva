import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { abrirPreferencias } from '../lib/consentimento'
import { escolherTratamento, FormAgendamento } from './FormAgendamento'
import { fotos, type Foto } from './fotos'
import { useTitulo } from '../painel/titulo'

// Clara é uma clínica fictícia: o site não traz endereço, telefone, registro profissional, convênios nem depoimentos,
// porque nada disso existe. Fotos só as conferidas e licenciadas (ver fotos.ts e CREDITOS-FOTOS.md).
const FEITIVA = 'https://feitiva.com.br/'
const MAX: CSSProperties = { maxWidth: 1200, margin: '0 auto', padding: '72px 24px' }
const titulo = (size: number): CSSProperties => ({ margin: 0, fontFamily: 'Fraunces, serif', fontWeight: 400, fontSize: `clamp(${Math.round(size * 0.65)}px, 6vw, ${size}px)` })
const linkRodape: CSSProperties = { color: '#D6DEDA', fontSize: 14, background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer', textDecoration: 'underline', minHeight: 24 }

function Img({ foto, alt, style }: { foto: Foto; alt: string; style: CSSProperties }) {
  return <img src={foto.url} alt={alt} loading="lazy" style={{ ...style, objectFit: 'cover', display: 'block' }} />
}

// Sem foto conferida para o tratamento: bloco tipográfico (decorativo; o nome já está no título do cartão)
function Tipografico({ nome }: { nome: string }) {
  return (
    <div aria-hidden="true" style={{ height: 140, background: '#E3F1ED', display: 'flex', alignItems: 'flex-end', padding: '0 18px 10px', boxSizing: 'border-box', overflow: 'hidden' }}>
      <span style={{ fontFamily: 'Fraunces, serif', fontSize: 56, lineHeight: 1, color: '#155B54' }}>{nome}</span>
    </div>
  )
}

export const TRATAMENTOS_CARTOES: { nome: string; texto: string; alt: string; foto?: Foto }[] = [
  { nome: 'Limpeza', texto: 'Remoção de tártaro e orientação para o dia a dia.', alt: '' },
  { nome: 'Clareamento', texto: 'Em consultório ou caseiro, acompanhado pela dentista.', alt: 'Close do sorriso de uma mulher com dentes brancos', foto: fotos.clareamento },
  { nome: 'Implante', texto: 'Reposição de dentes com planejamento por etapas.', alt: 'Modelo de implante dentário com dentes', foto: fotos.implante },
  { nome: 'Alinhadores', texto: 'Aparelho transparente, com consultas de acompanhamento.', alt: 'Pessoa colocando um alinhador dental transparente', foto: fotos.alinhadores },
  { nome: 'Canal', texto: 'Tratamento para salvar o dente e acabar com a dor.', alt: '' },
]

const navLink: CSSProperties = { color: '#1B1C1E', textDecoration: 'none', padding: '8px 0' }
const botaoCheio: CSSProperties = { background: '#155B54', color: '#FFFFFF', textDecoration: 'none', fontWeight: 600 }

// Faixa de demonstração no topo: deixa claro que a clínica é fictícia e liga o site ao painel e à Feitiva
export function FaixaDemo() {
  const link: CSSProperties = { color: '#FFFFFF', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3, padding: '4px 0', display: 'inline-block' }
  return (
    <div role="region" aria-label="Aviso de demonstração" style={{ background: '#1B1C1E', color: '#F6F7F4', fontSize: 14 }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '8px 24px', display: 'flex', flexWrap: 'wrap', gap: '4px 20px', alignItems: 'center', justifyContent: 'space-between' }}>
        <p style={{ margin: 0 }}>Clínica fictícia criada pela Feitiva para demonstração. Nada do que você digitar é enviado.</p>
        <p style={{ margin: 0, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          <Link to="/painel" style={link}>Testar o painel da clínica</Link>
          <a href={FEITIVA} style={link}>Voltar à Feitiva</a>
        </p>
      </div>
    </div>
  )
}

export function Cabecalho() {
  return (
    <header style={{ background: '#FFFFFF', borderBottom: '1px solid #D6DEDA' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '16px 24px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <Link to="/" aria-label="Clara Odontologia, início" style={{ textDecoration: 'none', color: '#1B1C1E', display: 'flex', alignItems: 'baseline', gap: 6 }}>
          <span style={{ fontFamily: 'Fraunces, serif', fontSize: 26, fontWeight: 600 }}>Clara</span>
          <span style={{ fontSize: 13, letterSpacing: '0.12em', textTransform: 'uppercase', color: '#52605D' }}>Odontologia</span>
        </Link>
        <nav aria-label="Principal" style={{ display: 'flex', flexWrap: 'wrap', gap: 24, fontSize: 15 }}>
          <a href="#tratamentos" style={navLink}>Tratamentos</a>
          <Link to="/painel" style={navLink}>Painel da clínica</Link>
        </nav>
        <a href="#agendar" onClick={(e) => { e.preventDefault(); escolherTratamento() }} style={{ ...botaoCheio, padding: '12px 20px', borderRadius: 10, fontSize: 15 }}>Agendar avaliação</a>
      </div>
    </header>
  )
}

export function Hero() {
  return (
    <section style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center' }}>
      <div style={{ flex: '1 1 460px', minWidth: 0 }}>
        <p style={{ margin: '0 0 16px', fontSize: 14, fontWeight: 600, color: '#155B54', letterSpacing: '0.08em', textTransform: 'uppercase' }}>Odontologia geral e estética</p>
        <h1 style={{ ...titulo(60), lineHeight: 1.05 }}>Seu sorriso cuidado com calma e sem pressa.</h1>
        <p style={{ margin: '20px 0 32px', fontSize: 18, lineHeight: 1.6, color: '#52605D', maxWidth: 520 }}>Da limpeza ao implante, com uma dentista só acompanhando você do começo ao fim. Agende a sua avaliação pelo site em um minuto.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <a href="#agendar" onClick={(e) => { e.preventDefault(); escolherTratamento() }} style={{ ...botaoCheio, padding: '16px 28px', borderRadius: 12, fontSize: 16 }}>Agendar avaliação</a>
          <Link to="/painel" style={{ background: '#FFFFFF', color: '#155B54', textDecoration: 'none', padding: '16px 28px', borderRadius: 12, fontWeight: 600, fontSize: 16, border: '1px solid #D6DEDA' }}>Ver o painel da clínica</Link>
        </div>
      </div>
      <Img foto={fotos.consultorio} alt="Consultório odontológico claro, com cadeira e equipamentos" style={{ flex: '1 1 440px', minWidth: 0, width: '100%', maxWidth: 560, height: 'clamp(240px, 60vw, 480px)', borderRadius: 24 }} />
    </section>
  )
}

export function Agendar() {
  return (
    <section id="agendar" aria-labelledby="agendar-t" style={{ background: '#FFFFFF', borderTop: '1px solid #D6DEDA' }}>
      <div style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48 }}>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <h2 id="agendar-t" style={{ ...titulo(44), marginBottom: 12 }}>Agende sua avaliação</h2>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: '#52605D' }}>Você escolhe o tratamento e o dia. Numa clínica de verdade, o pedido chega ao painel e a confirmação do horário sai pelo WhatsApp.</p>
        </div>
        <FormAgendamento />
      </div>
    </section>
  )
}

export function Rodape() {
  return (
    <footer id="contato" style={{ background: '#1B1C1E', color: '#D6DEDA' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto', padding: '48px 24px' }}>
        <div style={{ fontFamily: 'Fraunces, serif', fontSize: 24, color: '#FFFFFF' }}>Clara Odontologia</div>
        <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.6, maxWidth: 560 }}>Clínica fictícia, criada pela Feitiva para demonstrar um site com agendamento e o painel da clínica. Não tem endereço, telefone nem equipe reais.</p>
        <p style={{ margin: '16px 0 0', fontSize: 14, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          <Link to="/painel" style={{ color: '#D6DEDA' }}>Painel da clínica</Link>
          <Link to="/privacidade" style={{ color: '#D6DEDA' }}>Política de Privacidade</Link>
          <Link to="/cookies" style={{ color: '#D6DEDA' }}>Cookies</Link>
          <button type="button" onClick={abrirPreferencias} style={linkRodape}>Preferências de cookies</button>
          <a href={FEITIVA} style={{ color: '#D6DEDA' }}>Feito pela Feitiva</a>
        </p>
        <p style={{ margin: '12px 0 0', fontSize: 13 }}>
          Fotos: <a href="https://unsplash.com/license" style={{ color: '#D6DEDA' }}>Unsplash (licença Unsplash)</a> ·{' '}
          {Object.values(fotos).map((f, i) => (
            <span key={f.link}>{i > 0 && ', '}<a href={f.link} style={{ color: '#D6DEDA' }}>{f.autor}</a></span>
          ))}
        </p>
      </div>
    </footer>
  )
}

export const estiloPagina: CSSProperties = { fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', background: '#F6F7F4' }

export function Tratamentos() {
  return (
    <section id="tratamentos" aria-labelledby="tratamentos-t" style={{ background: '#FFFFFF', borderTop: '1px solid #D6DEDA', borderBottom: '1px solid #D6DEDA' }}>
      <div style={MAX}>
        <h2 id="tratamentos-t" style={{ ...titulo(40), marginBottom: 8 }}>Tratamentos</h2>
        <p style={{ margin: '0 0 36px', color: '#52605D', fontSize: 17 }}>Escolha um e já marque a avaliação.</p>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          {TRATAMENTOS_CARTOES.map((t) => (
            <li key={t.nome} style={{ border: '1px solid #D6DEDA', borderRadius: 16, overflow: 'hidden', background: '#F6F7F4', display: 'flex', flexDirection: 'column' }}>
              {t.foto ? <Img foto={t.foto} alt={t.alt} style={{ width: '100%', height: 140 }} /> : <Tipografico nome={t.nome} />}
              <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 6, flexGrow: 1 }}>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{t.nome}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#52605D', flexGrow: 1 }}>{t.texto}</p>
                <a href="#agendar" data-tratamento={t.nome} onClick={(e) => { e.preventDefault(); escolherTratamento(t.nome) }}
                  style={{ marginTop: 8, fontSize: 14, fontWeight: 600, padding: '6px 0', alignSelf: 'flex-start' }}>
                  Agendar {t.nome.toLowerCase()} <span aria-hidden="true">→</span>
                </a>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

function Pagina() {
  useTitulo('Clara Odontologia', 'demonstração da Feitiva')
  return (
    <div style={estiloPagina}>
      <FaixaDemo />
      <Cabecalho />
      <main>
        <Hero />
        <Tratamentos />
        <Agendar />
      </main>
      <Rodape />
    </div>
  )
}

// /landing é mantida para os links antigos; sem as seções de modelo, as duas versões ficaram iguais
export const Home = Pagina
export const Landing = Pagina
