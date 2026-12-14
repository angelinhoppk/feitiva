import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { diaBloqueado, FERIADOS, hojeSP } from '../lib/datas'
import { confirmarPedido, gradeDoMes, horaSP, marcarStatus, remarcar } from './agendaAcoes'
import { carregarMes, type DadosMes } from './dadosAgenda'
import { IndicadorSalvamento } from './IndicadorSalvamento'
import { STATUS } from './status'
import { useSalvamento } from './useSalvamento'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']
const DIAS_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const PERIODO: Record<string, [string, string]> = { manha: ['manhã', '09:00'], tarde: ['tarde', '14:00'], noite: ['noite', '18:00'] }
const INATIVO = ['cancelado', 'faltou']
const ERROS_DIA = { passado: 'Escolha uma data a partir de hoje', domingo: 'Não atendemos aos domingos', feriado: 'Não atendemos em feriados' }
const AVISOS: Record<string, string> = { ja_confirmado: 'Este pedido já foi confirmado.', invalido: 'Consulta finalizada não pode ser remarcada.' }

const demo = import.meta.env.VITE_DEMO_ABERTA === 'true'
function dataValida(d: string | null): d is string {
  if (!d || !/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(d)) return false
  const t = new Date(d+'T12:00:00Z')
  return Number.isFinite(t.valueOf()) && t.toISOString().slice(0,10) === d
}
const SP = (dia: string, hora: string) => `${dia}T${hora}:00-03:00`
const somaMin = (ts: string, min: number) => new Date(new Date(ts).getTime() + min * 6e4).toISOString()
const diaSemana = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay()

const botao = { font: 'inherit', fontSize: 12, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 8, padding: '0 12px', minHeight: 34 } as const
const botaoPri = { ...botao, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0 } as const
const seta = { width: 44, height: 44, border: '1px solid #D6DEDA', background: '#FFFFFF', borderRadius: 10, fontSize: 18 } as const
const campo = { font: 'inherit', fontSize: 13, border: '1px solid #D6DEDA', borderRadius: 8, padding: '6px 8px' } as const
const item = { padding: '14px 20px', borderBottom: '1px solid #EDF1EF', display: 'flex', flexDirection: 'column', gap: 8 } as const

export function Agenda() {
  const hoje = hojeSP()
  const [params] = useSearchParams()
  const diaParam = params.get('dia')
  const inicial = dataValida(diaParam) ? diaParam : hoje
  const [[ano, mes], setMes] = useState(() => [Number(inicial.slice(0, 4)), Number(inicial.slice(5, 7))])
  const [sel, setSel] = useState(inicial)
  const [dados, setDados] = useState<DadosMes | null>(null)
  const [aberto, setAberto] = useState<string | null>(null)
  const [form, setForm] = useState({ data: '', hora: '', duracao: '60' })
  const [aviso, setAviso] = useState<{ texto: string; erro: boolean } | null>(null)
  const [whatsapp, setWhatsapp] = useState<string | null>(null)
  const [erroCarga, setErroCarga] = useState(false)
  const { estado, executar } = useSalvamento()

  const pedido = useRef(0)
  const ocupado = useRef(false)
  const recarregar = useCallback(() => {
    const atual = ++pedido.current
    return carregarMes(ano, mes).then(d => {
      if (atual === pedido.current) { setDados(d); setErroCarga(false) }
    }, () => { if (atual === pedido.current) setErroCarga(true) })
  }, [ano, mes])
  const selecionar = (dia: string) => {
    const [a,m] = dia.split('-').map(Number)
    if (a !== ano || m !== mes) {
      pedido.current++
      setDados(null)
      setMes([a,m])
    }
    setSel(dia)
    setAberto(null)
    setAviso(null)
    setWhatsapp(null)
  }
  useEffect(() => { recarregar() }, [recarregar])

  const mudarMes = (d: number) => {
    const m0 = ano * 12 + mes - 1 + d
    const [a, m] = [Math.floor(m0 / 12), (m0 % 12) + 1]
    selecionar(`${a}-${String(m).padStart(2, '0')}-01`)
  }

  const acao = async (fn: () => Promise<{ ok: boolean; motivo?: string } | void>, depois?: (r: any) => void) => {
    if (ocupado.current) return
    ocupado.current = true
    setAviso(null)
    try {
      // !ok rejeita para o IndicadorSalvamento não mostrar "Salvo"
      const r = await executar(async () => {
        const r = await fn()
        if (r && !r.ok) throw { motivo: r.motivo }
        return r
      })
      setAberto(null)
      await recarregar()
      depois?.(r)
    } catch (e) {
      const motivo = (e as { motivo?: string })?.motivo
      if (!motivo) return // falha de rede: IndicadorSalvamento mostra
      setAviso(motivo === 'conflito'
        ? { texto: 'Já existe consulta nesse horário', erro: true }
        : { texto: AVISOS[motivo] ?? 'Não encontrado.', erro: false })
    } finally { ocupado.current = false }
  }

  const abrir = (chave: string, f: Partial<typeof form>) => {
    setAviso(null)
    setAberto(chave)
    setForm({ data: '', hora: '', duracao: '60', ...f })
  }

  const dataInvalida = form.data ? diaBloqueado(form.data) : false
  const duracaoValida = Number(form.duracao) >= 15 && Number(form.duracao) % 15 === 0
  const doDia = (iso: string) => (dados?.consultas ?? []).filter(c => hojeSP(new Date(c.inicio)) === iso)
  const lista = doDia(sel).sort((a, b) => new Date(a.inicio).getTime() - new Date(b.inicio).getTime())
  const pedidos = (dados?.pedidosAbertos ?? []).filter(p => p.dia === sel)
  const [, mSel, dSel] = sel.split('-')

  if (erroCarga) return (
    <div role="alert">
      <p>Não foi possível carregar.</p>
      <button type="button" onClick={recarregar} style={{ ...botaoPri, fontSize: 14, minHeight: 36 }}>Tentar de novo</button>
    </div>
  )

  return (
    <>
      {/* abaixo de 560 px a célula só mostra o dia e os marcadores; "N consultas" e "Fechado" ficam no nome acessível e na legenda */}
      <style>{'@media (max-width:559px){.cl-cel{min-height:72px!important;padding:6px 4px!important}.cl-cel-det{display:none!important}}'}</style>
      <div className="agenda-head" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="button" aria-label="Mês anterior" onClick={() => mudarMes(-1)} style={seta}>‹</button>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>{MESES[mes - 1][0].toUpperCase() + MESES[mes - 1].slice(1)} {ano}</h1>
          <button type="button" aria-label="Próximo mês" onClick={() => mudarMes(1)} style={seta}>›</button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button type="button" className="cl-light" onClick={()=>selecionar(hoje)}>Hoje</button>
          <IndicadorSalvamento estado={estado} />
        </div>
      </div>

      {aviso && (
        <p aria-live="polite" role={aviso.erro ? 'alert' : undefined} style={{ margin: 0, fontSize: 14, fontWeight: aviso.erro ? 600 : 400, color: aviso.erro ? '#A52D35' : '#52605D' }}>{aviso.texto}</p>
      )}
      {whatsapp && (
        <p style={{ margin: 0, fontSize: 14, display: 'flex', gap: 12, alignItems: 'center' }}>
          Consulta confirmada.
          {!demo && <a href={whatsapp} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>Abrir WhatsApp</a>}
          <button type="button" onClick={() => setWhatsapp(null)} style={botao}>Fechar</button>
        </p>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <section className="calendar" aria-label="Calendário de consultas" style={{ flex: '3 1 620px', minWidth: 0, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', borderBottom: '1px solid #D6DEDA', background: '#F6F7F4' }}>
            {SEMANA.map(w => <div key={w} style={{ padding: '10px 12px', fontSize: 12, fontWeight: 600, color: '#52605D', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{w}</div>)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
            {gradeDoMes(ano, mes).map(({ iso, doMes }) => {
              const n = Number(iso.slice(8))
              if (!doMes) return (
                <div key={iso} className="cl-cel" style={{ minHeight: 118, padding: 10, boxSizing: 'border-box', borderRight: '1px solid #EDF1EF', borderBottom: '1px solid #EDF1EF', background: '#FAFBF9', color: '#9AA5A2', fontSize: 15, fontWeight: 600 }}>{n}</div>
              )
              const ativas = doDia(iso).filter(c => !INATIVO.includes(c.status))
              const conf = ativas.filter(c => c.status === 'confirmado').length
              const pend = ativas.filter(c => c.status === 'agendado').length + (dados?.pedidosAbertos ?? []).filter(p => p.dia === iso).length
              const fechado = FERIADOS[iso] ?? (diaSemana(iso) === 0 ? 'Fechado' : null)
              const escolhido = iso === sel
              return (
                <button key={iso} type="button" aria-pressed={escolhido} aria-current={iso === hoje ? "date" : undefined} onClick={() => selecionar(iso)}
                  aria-label={`${n} de ${MESES[mes - 1]}, ${ativas.length} ${ativas.length === 1 ? 'consulta' : 'consultas'}${fechado ? `, fechado${fechado !== 'Fechado' ? ` (${fechado})` : ''}` : ''}`} aria-description={pend ? `${pend} pendência(s)` : undefined} className="cl-cel"
                  style={{ font: 'inherit', textAlign: 'left', cursor: 'pointer', minHeight: 118, padding: 10, border: 0, borderRight: '1px solid #EDF1EF', borderBottom: '1px solid #EDF1EF', background: escolhido ? '#E3F1ED' : fechado ? '#F3F4F2' : '#FFFFFF', boxShadow: escolhido ? 'inset 0 0 0 2px #155B54' : 'none', display: 'flex', flexDirection: 'column', gap: 6, color: escolhido || iso === hoje ? '#155B54' : '#1B1C1E' }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{n}</span>
                  {ativas.length > 0 && <span className="cl-cel-det" style={{ fontSize: 12, color: '#52605D' }}>{ativas.length} {ativas.length === 1 ? 'consulta' : 'consultas'}</span>}
                  {(conf > 0 || pend > 0) && (
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {conf > 0 && <span style={{ fontSize: 11, fontWeight: 600, color: '#246547', background: '#EAF3EE', borderRadius: 6, padding: '2px 6px' }}>✓ {conf}</span>}
                      {pend > 0 && <span style={{ fontSize: 11, fontWeight: 600, color: '#285B84', background: '#EAF0F6', borderRadius: 6, padding: '2px 6px' }}>● {pend}</span>}
                    </span>
                  )}
                  {fechado && <span className="cl-cel-det" style={{ fontSize: 12, color: '#58615F' }}>{fechado}</span>}
                </button>
              )
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, padding: '12px 16px', fontSize: 12, color: '#52605D', borderTop: '1px solid #D6DEDA' }}>
            <span><b style={{ color: '#246547' }}>✓</b> confirmadas</span><span><b style={{ color: '#285B84' }}>●</b> a confirmar</span><span>Dia fechado em cinza</span>
          </div>
        </section>

        <aside className="day-list" aria-labelledby="dia-selecionado" style={{ flex: '1 1 300px', minWidth: 0, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ padding: '18px 20px', borderBottom: '1px solid #D6DEDA' }}>
            <p id="dia-selecionado" style={{ margin: 0, fontSize: 13, color: '#52605D' }}>Dia selecionado</p>
            <h2 style={{ margin: '2px 0 0', fontSize: 20, fontWeight: 600 }}>{DIAS_LONGOS[diaSemana(sel)]}, {Number(dSel)} de {MESES[Number(mSel) - 1]}</h2>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {lista.map(c => {
              const [texto, cor] = STATUS[c.status]
              const duracao = (new Date(c.fim).getTime() - new Date(c.inicio).getTime()) / 6e4
              return (
                <li key={c.id} style={item}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{horaSP(c.inicio)}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: cor, border: `1px solid ${cor}`, borderRadius: 999, padding: '3px 10px' }}>{texto}</span>
                  </div>
                  <div><div style={{ fontWeight: 500 }}>{c.nome}</div><div style={{ fontSize: 13, color: '#52605D' }}>{c.procedimento}</div></div>
                  {c.status !== 'finalizado' && c.status !== 'atendimento' && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {c.status === 'agendado' && <button type="button" style={botaoPri} onClick={() => acao(() => marcarStatus(c.id, 'confirmado'))} aria-label={`Confirmar consulta de ${c.nome}, ${horaSP(c.inicio)}`}>Confirmar</button>}
                      <button type="button" style={botao} onClick={() => aberto === `r:${c.id}` ? setAberto(null) : abrir(`r:${c.id}`, { data: sel })} aria-expanded={aberto === `r:${c.id}`} aria-label={`Remarcar consulta de ${c.nome}, ${horaSP(c.inicio)}`}>Remarcar</button>
                      {['agendado','confirmado'].includes(c.status) && <button type="button" style={botao} onClick={() => setAberto('faltou:' + c.id)} aria-label={`Marcar falta de ${c.nome}, ${horaSP(c.inicio)}`}>Faltou</button>}
                      {!INATIVO.includes(c.status) && <button type="button" style={{ ...botao, color: '#A52D35' }} onClick={() => setAberto('cancelado:' + c.id)} aria-label={`Cancelar consulta de ${c.nome}, ${horaSP(c.inicio)}`}>Cancelar</button>}
                    </div>
                  )}
                  {(aberto === 'faltou:' + c.id || aberto === 'cancelado:' + c.id) && (
                    <div role="group" aria-label="Revisar alteração">
                      <p role="alert">{aberto.startsWith('faltou:') ? 'Registrar falta' : 'Cancelar consulta'} de {c.nome} às {horaSP(c.inicio)}?</p>
                      <button type="button" style={botao} onClick={() => setAberto(null)}>Voltar</button>{' '}
                      <button type="button" style={botaoPri} onClick={() => acao(() => marcarStatus(c.id, aberto.startsWith('faltou:') ? 'faltou' : 'cancelado'))}>Confirmar alteração</button>
                    </div>
                  )}
                  {aberto === `r:${c.id}` && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', fontSize: 13 }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Nova data
                        <input type="date" min={hoje} value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} style={campo} /></label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Novo horário
                        <input type="time" value={form.hora} onChange={e => setForm({ ...form, hora: e.target.value })} style={campo} /></label>
                      <button type="button" style={botaoPri} disabled={!form.data || !form.hora || !!dataInvalida || estado === "salvando"}
                        onClick={() => { const ini = SP(form.data, form.hora); acao(() => remarcar(c.id, ini, somaMin(ini, duracao)), () => {
                          selecionar(form.data)
                          setAviso({texto:'Consulta remarcada para ' + form.data.split('-').reverse().join('/') + ' às ' + form.hora + '.',erro:false})
                        }) }}>Salvar</button>
                      <button type="button" style={botao} onClick={()=>setAberto(null)}>Voltar</button>
                      {dataInvalida && <span role="alert">{ERROS_DIA[dataInvalida]}</span>}
                    </div>
                  )}
                </li>
              )
            })}
            {pedidos.map(p => {
              const bloqueio = form.data ? diaBloqueado(form.data) : false
              return (
              <li key={p.id} style={item}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                  <span style={{ fontWeight: 600 }}>{PERIODO[p.periodo]?.[0] ?? p.periodo}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#285B84', border: '1px solid #285B84', borderRadius: 999, padding: '3px 10px' }}>Pedido do site</span>
                </div>
                <div><div style={{ fontWeight: 500 }}>{p.nome}</div><div style={{ fontSize: 13, color: '#52605D' }}>{p.tratamento}</div></div>
                {aberto === `p:${p.id}` ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end', fontSize: 13 }}>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Data
                      <input type="date" min={hoje} value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} style={campo} /></label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Início
                      <input type="time" value={form.hora} onChange={e => setForm({ ...form, hora: e.target.value })} style={campo} /></label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Duração (min)
                      <input type="number" min="15" step="15" value={form.duracao} onChange={e => setForm({ ...form, duracao: e.target.value })} style={{ ...campo, width: 70 }} /></label>
                    <button type="button" style={botaoPri} disabled={!form.data || !!bloqueio || !form.hora || !duracaoValida || estado === 'salvando'}
                      onClick={() => {
                        const ini = SP(form.data, form.hora)
                        acao(() => confirmarPedido(p.id, ini, somaMin(ini, Number(form.duracao))), r => { selecionar(form.data); setWhatsapp(r.whatsapp) })
                      }}>{demo ? 'Confirmar na demonstração' : 'Confirmar e enviar WhatsApp'}</button>
                    <button type="button" style={botao} onClick={()=>setAberto(null)}>Voltar</button>
                    {!duracaoValida && <span role="alert">Use intervalos de 15 minutos.</span>}
                    {bloqueio && <span role="alert" style={{ width: '100%', color: '#A52D35' }}>{ERROS_DIA[bloqueio]}</span>}
                  </div>
                ) : (
                  <div><button type="button" style={botaoPri} onClick={() => abrir(`p:${p.id}`, { data: p.dia, hora: PERIODO[p.periodo]?.[1] ?? '' })} aria-label={`Confirmar horário do pedido de ${p.nome}`}>Confirmar horário</button></div>
                )}
              </li>
              )
            })}
          </ul>
          {!dados && <p role="status">Carregando agenda…</p>}
          {dados && lista.length === 0 && pedidos.length === 0 && <p style={{ margin: 0, padding: '24px 20px', color: '#52605D', fontSize: 14 }}>Nenhuma consulta neste dia.</p>}
        </aside>
      </div>
    </>
  )
}


