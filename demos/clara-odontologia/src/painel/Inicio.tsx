import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatarData, formatarMoeda, hojeSP } from '../lib/datas'
import { linkWhatsApp } from '../lib/whatsapp'
import { marcarStatus } from './agendaAcoes'
import { carregarInicio, type DadosInicio, type StatusConsulta } from './dadosInicio'
import { IndicadorSalvamento } from './IndicadorSalvamento'
import { STATUS } from './status'
import { useSalvamento } from './useSalvamento'

const PERIODO: Record<string, string> = { manha: 'manhã', tarde: 'tarde', noite: 'noite' }
const PROXIMO: Partial<Record<StatusConsulta, [string, 'confirmado' | 'aguardando' | 'atendimento' | 'finalizado']>> = {
  agendado: ['Confirmar', 'confirmado'],
  confirmado: ['Chegou', 'aguardando'],
  aguardando: ['Iniciar atendimento', 'atendimento'],
  atendimento: ['Finalizar', 'finalizado'],
}
const horaSP = () => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hourCycle: 'h23' }).format(new Date()))
const saudacao = () => { const h = horaSP(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite' }

const cartao = { background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16 } as const
const botaoSec = { font: 'inherit', fontSize: 13, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 8, padding: '0 14px', minHeight: 36 } as const
const botaoPri = { ...botaoSec, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0 } as const

export function Inicio() {
  const [dados, setDados] = useState<DadosInicio | null>(null)
  const [erro, setErro] = useState(false)
  const [termo, setTermo] = useState('')
  const navigate = useNavigate()
  const { estado, executar } = useSalvamento()
  const hoje = hojeSP()

  const carregar = useCallback(() => {
    setErro(false)
    setDados(null)
    carregarInicio(hoje).then(setDados, () => setErro(true))
  }, [hoje])
  useEffect(carregar, [carregar])

  const avancar = (id: string, status: 'confirmado' | 'aguardando' | 'atendimento' | 'finalizado') =>
    executar(() => marcarStatus(id, status)).then(() => carregarInicio(hoje).then(setDados), () => {}) // falha: IndicadorSalvamento mostra

  const buscar = (e: FormEvent) => {
    e.preventDefault()
    navigate(`/painel/pacientes?q=${encodeURIComponent(termo.trim())}`)
  }

  if (erro) return (
    <div role="alert">
      <p>Não foi possível carregar.</p>
      <button type="button" onClick={carregar} style={botaoPri}>Tentar de novo</button>
    </div>
  )
  if (!dados) return <p style={{ color: '#52605D' }}>Carregando…</p>

  const numeros = [
    ['Consultas hoje', String(dados.consultasHoje.length), 'Ver lista', '/painel/agenda'],
    ['Pedidos do site', String(dados.pedidosAbertos.length), 'Confirmar agora', '/painel/agenda'],
    ['Recebido hoje', formatarMoeda(dados.recebidoHojeCentavos), 'Abrir financeiro', '/painel/financeiro'],
    ['Retornos pendentes', String(dados.retornosPendentes.length), 'Ver pacientes', '/painel/pacientes'],
  ]

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <p style={{ margin: 0, color: '#52605D', fontSize: 14 }}>{formatarData(hoje)}</p>
          <h1 style={{ margin: '4px 0 0', fontSize: 28, fontWeight: 600 }}>{saudacao()}, Dra. Clara</h1>
        </div>
        <form className="patient-search" onSubmit={buscar} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <IndicadorSalvamento estado={estado} />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 10, padding: '0 14px', minHeight: 44, fontSize: 14, color: '#52605D' }}>
            Buscar<input type="search" value={termo} onChange={e => setTermo(e.target.value)} placeholder="Paciente ou telefone" style={{ font: 'inherit', border: 0, outline: 'none', width: 180, color: '#1B1C1E' }} />
          </label><button type="submit" style={botaoPri}>Pesquisar</button>
        </form>
      </div>

      <div className="metrics" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        {numeros.map(([rotulo, valor, acao, to]) => (
          <Link className="metric" key={rotulo} to={to} style={{ ...cartao, borderRadius: 14, textDecoration: 'none', color: '#1B1C1E', padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, color: '#52605D' }}>{rotulo}</span>
            <span style={{ fontSize: 30, fontWeight: 600 }}>{valor}</span>
            <span style={{ fontSize: 13, color: '#155B54', fontWeight: 500 }}>{acao}</span>
          </Link>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <section style={{ ...cartao, flex: '2 1 480px', minWidth: 0, overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px', borderBottom: '1px solid #D6DEDA', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>Hoje</h2>
            <Link to="/painel/agenda" style={{ fontSize: 14, fontWeight: 500 }}>Ver agenda do mês</Link>
          </div>
          {dados.consultasHoje.length === 0 && <p style={{ margin: 0, padding: '14px 20px', color: '#52605D' }}>Nenhuma consulta hoje.</p>}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {dados.consultasHoje.map(c => {
            const [texto, cor] = STATUS[c.status]
            const proximo = PROXIMO[c.status]
            return (
              <li className="appointment" key={c.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, padding: '14px 20px', borderBottom: '1px solid #EDF1EF', background: c.status === 'atendimento' ? '#F4F1F8' : '#FFFFFF' }}>
                <span style={{ width: 52, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{c.hora}</span>
                <div style={{ flex: '1 1 200px', minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{c.nome}</div>
                  <div style={{ fontSize: 13, color: '#52605D' }}>{c.procedimento}</div>
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, color: cor, border: `1px solid ${cor}`, borderRadius: 999, padding: '4px 12px' }}>{texto}</span>
                {proximo && <button type="button" style={botaoPri} disabled={estado === 'salvando'} onClick={() => avancar(c.id, proximo[1])} aria-label={`${proximo[0]}: ${c.nome}, ${c.hora}`}>{proximo[0]}</button>}
                <Link to={`/painel/pacientes/${c.pacienteId}`} style={{ ...botaoSec, fontWeight: 600, color: '#155B54', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }} aria-label={`Abrir ficha de ${c.nome}, consulta das ${c.hora}`}>Abrir ficha</Link>
              </li>
            )
          })}
          </ul>
        </section>

        <div style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 24 }}>
          <section style={{ ...cartao, padding: 20 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 600 }}>Pedidos do site</h2>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#52605D' }}>Esperando você confirmar o horário</p>
            {dados.pedidosAbertos.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#52605D' }}>Nenhum pedido esperando</p>}
            {dados.pedidosAbertos.map(p => (
              <div key={p.id} style={{ padding: '12px 0', borderTop: '1px solid #EDF1EF', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontWeight: 500 }}>{p.nome}</span>
                  <span style={{ fontSize: 13, color: '#52605D' }}>{formatarData(p.dia)} · {PERIODO[p.periodo] ?? p.periodo}</span>
                </div>
                <div style={{ fontSize: 13, color: '#52605D' }}>{p.tratamento}{p.origem && ` · ${p.origem}`}</div>
                <div><Link to={`/painel/agenda?dia=${p.dia}`} style={{ ...botaoPri, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }} aria-label={`Confirmar horário do pedido de ${p.nome}, ${formatarData(p.dia)}`}>Confirmar horário</Link></div>
              </div>
            ))}
          </section>
          <section style={{ ...cartao, padding: 20 }}>
            <h2 style={{ margin: '0 0 4px', fontSize: 17, fontWeight: 600 }}>Retornos pendentes</h2>
            <p style={{ margin: '0 0 12px', fontSize: 13, color: '#52605D' }}>Saíram sem marcar o retorno pedido</p>
            {dados.retornosPendentes.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#52605D' }}>Nenhum retorno pendente</p>}
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {dados.retornosPendentes.map(r => (
              <li key={r.pacienteId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 0', borderTop: '1px solid #EDF1EF' }}>
                <div>
                  <div style={{ fontWeight: 500, fontSize: 14 }}>{r.nome}</div>
                  <div style={{ fontSize: 13, color: '#52605D' }}>{r.motivo}</div>
                </div>
                 {import.meta.env.VITE_DEMO_ABERTA === 'true' ? <Link to={`/painel/pacientes/${r.pacienteId}`} aria-label={`Ver retorno de ${r.nome}`}>Ver ficha</Link> : <a href={linkWhatsApp(r.telefone, `Olá, ${r.nome}! Está na hora do seu retorno na Clara Odontologia. Quer agendar?`)} target="_blank" rel="noopener"
                  style={{ ...botaoSec, border: 0, fontWeight: 600, color: '#155B54', textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }} aria-label={`Chamar ${r.nome} no WhatsApp (abre em nova aba)`}>Chamar</a>}
              </li>
            ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  )
}
