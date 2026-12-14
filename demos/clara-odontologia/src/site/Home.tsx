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

export const TRATAMENTOS_CARTOES: { nome: string; texto: string; alt: string; foto?: Foto }[] = [
  { nome: 'Limpeza', texto: 'Remoção de tártaro e orientação para o dia a dia.', alt: '' },
  { nome: 'Clareamento', texto: 'Em consultório ou caseiro, acompanhado pela dentista.', alt: 'Close do sorriso de uma mulher com dentes brancos', foto: fotos.clareamento },
  { nome: 'Implante', texto: 'Reposição de dentes com planejamento por etapas.', alt: 'Modelo de implante dentário com dentes', foto: fotos.implante },
  { nome: 'Alinhadores', texto: 'Aparelho transparente, com consultas de acompanhamento.', alt: 'Pessoa colocando um alinhador dental transparente', foto: fotos.alinhadores },
  { nome: 'Canal', texto: 'Cuidado da parte interna do dente para preservar sua estrutura.', alt: '' },
]


export function FaixaDemo() {
  return <div className="notice" role="region" aria-label="Aviso de demonstração">
    <div className="wrap"><span>Clínica fictícia criada pela Feitiva<span className="long"> · Demonstração sem envio de dados</span></span>
    <Link to="/painel">Testar o painel da clínica ↗</Link></div>
  </div>
}

function Marca(){
  return <Link className="brand" to="/" aria-label="Clara Odontologia, início">
    <svg width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      {[0,60,120,180,240,300].map(a=><ellipse key={a} cx="24" cy="14" rx="7" ry="12" transform={`rotate(${a} 24 24)`}/>)}
    </svg><span>Clara<small>Odontologia</small></span>
  </Link>
}

export function Cabecalho(){
  return <header className="wrap mast"><Marca/>
    <nav aria-label="Principal"><a href="#tratamentos">Tratamentos</a><a href="#visita">Primeira consulta</a><a href="#duvidas">Dúvidas</a></nav>
    <a className="action" href="#agendar" onClick={e=>{e.preventDefault();escolherTratamento()}}>Agendar avaliação <span aria-hidden="true">↗</span></a>
  </header>
}

export function Hero(){
  return <section className="wrap hero">
    <div><p className="eyebrow">Odontologia geral e estética</p>
    <h1>Seu sorriso,<br/><em>no seu tempo.</em></h1>
    <p className="lead">Da primeira avaliação ao acompanhamento, você entende cada etapa e decide com a dentista como cuidar do seu sorriso.</p>
    <div className="actions"><a className="action" href="#agendar" onClick={e=>{e.preventDefault();escolherTratamento()}}>Agendar avaliação <span aria-hidden="true">↗</span></a>
    <a href="#tratamentos">Ver tratamentos ↓</a></div></div>
    <figure><img width={fotos.clareamento.width} height={fotos.clareamento.height} src={fotos.clareamento.url} alt="Detalhe de um sorriso, em fotografia ilustrativa" fetchPriority="high"/>
    <svg className="seal" viewBox="0 0 120 120" aria-hidden="true">
      <defs><path id="seal-circle" d="M60 60m-44 0a44 44 0 1 1 88 0a44 44 0 1 1 -88 0"/></defs>
      <text><textPath href="#seal-circle" textLength="274">CLARA • ODONTOLOGIA • CLARA • ODONTOLOGIA • </textPath></text>
      <path d="M35 55 Q60 88 85 55 M70 44h16M78 36v16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
    </svg></figure>
  </section>
}

function Visita(){
  return <section id="visita" className="wrap visit">
    <img loading="lazy" width={fotos.consultorio.width} height={fotos.consultorio.height} src={fotos.consultorio.url} alt="Consultório ilustrativo com cadeira odontológica e iluminação natural"/>
    <div><p className="eyebrow">Primeira consulta</p><h2>Antes de tudo,<br/><em>uma conversa.</em></h2>
    <ol>{['Conte o que trouxe você até aqui e tire suas dúvidas.','A dentista examina o seu sorriso e explica o que encontrou.','Vocês comparam as opções, os custos e os próximos passos.'].map((t,i)=><li key={i}>{t}</li>)}</ol>
    <a href="#agendar">Escolher um dia ↓</a></div>
  </section>
}
function Duvidas(){
  return <section className="wrap questions" id="duvidas"><h2>Dúvidas frequentes</h2><div>
  {[
    ['Preciso saber qual tratamento escolher?', 'Não. Escolha “Avaliação” para começar por uma conversa com a dentista.'],
    ['O horário fica reservado?', 'Esta é uma simulação. A data e o período escolhidos servem para demonstrar o pedido, sem marcar uma consulta real.'],
    ['Como posso conhecer o painel?', 'Abra o painel da clínica para explorar a agenda, o odontograma e os relatórios com dados fictícios. O pedido desta página fica apenas na tela.']
  ].map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}
  <Link to="/painel">Conhecer o painel da clínica ↗</Link></div></section>
}

export function Agendar() {
  return (
    <section id="agendar" aria-labelledby="agendar-t" style={{ background: '#FFFFFF', borderTop: '1px solid #D6DEDA' }}>
      <div style={{ ...MAX, display: 'flex', flexWrap: 'wrap', gap: 48 }}>
        <div style={{ flex: '1 1 360px', minWidth: 0 }}>
          <h2 id="agendar-t" style={{ ...titulo(44), marginBottom: 12 }}>Agende sua avaliação</h2>
          <p style={{ margin: 0, fontSize: 17, lineHeight: 1.6, color: '#52605D' }}>Escolha o tratamento, o dia e o período de sua preferência. Use os dados de exemplo para testar o pedido sem enviar informações pessoais.</p>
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


export function Tratamentos(){
  return <section id="tratamentos" aria-labelledby="tratamentos-t"><div className="wrap treatments">
    <div><p className="eyebrow">Cuidados para o seu sorriso</p><h2 id="tratamentos-t">Tratamentos</h2>
    <div className="photos">{[fotos.implante,fotos.alinhadores].map(f=><img key={f.autor} width={f.width} height={f.height} src={f.url} alt="" loading="lazy"/>)}</div></div>
    <ul>{TRATAMENTOS_CARTOES.map((t,i)=><li key={t.nome}>
      <a href="#agendar" aria-label={`Agendar ${t.nome.toLowerCase()}`} data-tratamento={t.nome} onClick={e=>{e.preventDefault();escolherTratamento(t.nome)}}>
      <span aria-hidden="true">0{i+1}</span><div><h3>{t.nome}</h3><p>{t.texto}</p></div><b aria-hidden="true">↗</b></a>
    </li>)}</ul>
  </div></section>
}

function Pagina() {
  useTitulo('Clara Odontologia', 'demonstração da Feitiva')
  return (
    <div className="clara">
      <a className="skip" href="#principal">Pular para o conteúdo</a><FaixaDemo />
      <Cabecalho />
      <main id="principal">
        <Hero />
        <Tratamentos />
        <Visita /><Agendar /><Duvidas />
      </main>
      <Rodape />
    </div>
  )
}

// /landing é mantida para os links antigos; sem as seções de modelo, as duas versões ficaram iguais
export const Home = Pagina
export const Landing = Pagina

