import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { formatarData, formatarMoeda, hojeSP, idadeEm } from '../lib/datas'
import { carregarFicha, salvarDente, type Dente, type Ficha as FichaDados, type Paciente } from './dadosPacientes'
import { IndicadorSalvamento } from './IndicadorSalvamento'
import { Odontograma, PainelDente } from './Odontograma'
import { Orcamento } from './Orcamento'
import { useSalvamento } from './useSalvamento'
import { useTitulo } from './titulo'

const ABAS = ['Resumo', 'Odontograma', 'Orçamento', 'Histórico', 'Financeiro'] as const
type Aba = (typeof ABAS)[number]

const cartao = { background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20 } as const

export const formatarTelefone = (t: string | null) => {
  const d = (t ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return t ?? ''
}
const formatarCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')

function Historico({ itens }: { itens: FichaDados['historico'] }) {
  return (
    <section style={cartao}>
      <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 600 }}>Histórico</h2>
      {itens.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#52605D' }}>Nenhum atendimento ainda.</p>}
      {itens.map(h => (
        <div key={h.id} style={{ padding: '8px 0', borderTop: '1px solid #EDF1EF' }}>
          <div style={{ fontSize: 13, color: '#52605D' }}>{formatarData(hojeSP(new Date(h.inicio)))}</div>
          <div style={{ fontSize: 14 }}>{h.procedimento}{h.dente ? ` · dente ${h.dente}` : ''}{h.status === 'cancelado' ? ' (cancelada)' : ''}</div>
        </div>
      ))}
    </section>
  )
}

function Alergia({ p }: { p: Paciente }) {
  const [texto, cor, fundo, borda] =
    p.alergias === 'sim' ? [p.alergias_detalhe?.trim() ? `Alergia: ${p.alergias_detalhe.trim()}` : 'Alergia relatada', '#A52D35', '#FBEDEE', '#E9C3C6']
    : p.alergias === 'nao' ? ['Sem alergias relatadas', '#52605D', '#FFFFFF', '#D6DEDA']
    : ['Alergias: não informado', '#52605D', '#FFFFFF', '#D6DEDA']
  return <span style={{ fontSize: 13, fontWeight: 600, color: cor, background: fundo, border: `1px solid ${borda}`, borderRadius: 999, padding: '6px 12px' }}>{texto}</span>
}

const iniciais = (nome: string) => nome.split(' ').filter(Boolean).map(s => s[0]).slice(0, 2).join('').toUpperCase()

export function Ficha() {
  const { id = '' } = useParams()
  const [ficha, setFicha] = useState<FichaDados | null>(null)
  const [dentes, setDentes] = useState<Record<number, Dente>>({})
  const [erro, setErro] = useState(false)
  const [sel, setSel] = useState(36)
  const [aba, setAba] = useState<Aba>('Odontograma')
  const { estado, executar } = useSalvamento()
  const abasRef = useRef<(HTMLButtonElement | null)[]>([])
  useTitulo('Ficha do paciente')

  const carregar = useCallback(() => {
    setErro(false)
    setFicha(null)
    carregarFicha(id).then(f => {
      setFicha(f)
      setDentes(Object.fromEntries(f.dentes.map(d => [d.numero, d])))
    }, () => setErro(true))
  }, [id])
  useEffect(carregar, [carregar])

  if (erro) return (
    <div role="alert">
      <p>Não foi possível carregar.</p>
      <button type="button" onClick={carregar} style={{ font: 'inherit', fontSize: 13, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0, borderRadius: 8, padding: '0 14px', minHeight: 36 }}>Tentar de novo</button>
    </div>
  )
  if (!ficha) return <p style={{ color: '#52605D' }}>Carregando…</p>

  const { paciente: p } = ficha
  // abas no padrão WAI-ARIA: setas, Home e End trocam de aba e levam o foco junto
  const teclaAba = (e: KeyboardEvent, i: number) => {
    const n = ABAS.length
    const alvo = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1
    if (alvo < 0) return
    e.preventDefault()
    setAba(ABAS[alvo])
    abasRef.current[alvo]?.focus()
  }
  const idAba = (a: string) => `aba-${ABAS.indexOf(a as Aba)}`
  const marcar = (novo: 'realizado' | 'planejado' | 'saudavel') =>
    executar(() => salvarDente(p.id, sel, novo)).then(
      () => setDentes(d => ({ ...d, [sel]: { numero: sel, estado: novo, nota: d[sel]?.nota ?? null } })),
      () => {},
    )

  const [a, m, d] = (p.nascimento ?? '').split('-')
  const detalhes = [
    p.nascimento && `${idadeEm(p.nascimento, hojeSP())} anos · nasc. ${d}/${m}/${a}`,
    formatarTelefone(p.telefone),
    p.responsavel && `Resp.: ${p.responsavel}`,
  ].filter(Boolean).join(' · ')

  return (
    <>
      <Link to="/painel/pacientes" className="back-list">← Pacientes</Link>
      <section className="record-header" style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div aria-hidden="true" style={{ width: 56, height: 56, borderRadius: '50%', background: '#E3F1ED', color: '#155B54', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 600, fontSize: 20 }}>{iniciais(p.nome)}</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{p.nome}</h1>
            <p style={{ margin: '4px 0 0', fontSize: 14, color: '#52605D' }}>{detalhes}</p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <Alergia p={p} />
          <IndicadorSalvamento estado={estado} />
        </div>
      </section>

      <div role="tablist" aria-label={`Ficha de ${p.nome}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, borderBottom: '1px solid #D6DEDA' }}>
        {ABAS.map((a2, i) => (
          <button key={a2} ref={el => { abasRef.current[i] = el }} id={idAba(a2)} type="button" role="tab" aria-selected={aba === a2} aria-controls="aba-painel"
            tabIndex={aba === a2 ? 0 : -1} onClick={() => setAba(a2)} onKeyDown={e => teclaAba(e, i)}
            style={{ font: 'inherit', fontSize: 15, padding: '12px 16px', background: 'none', border: 0, cursor: 'pointer', borderBottom: aba === a2 ? '2px solid #155B54' : '2px solid transparent', color: aba === a2 ? '#155B54' : '#1B1C1E', fontWeight: aba === a2 ? 600 : 400 }}>{a2}</button>
        ))}
      </div>

      <div role="tabpanel" id="aba-painel" aria-labelledby={idAba(aba)} tabIndex={0} style={{ outlineOffset: 4 }}>

      {aba === 'Odontograma' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
          <Odontograma dentes={dentes} selecionado={sel} onSelecionar={setSel} />
          <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <PainelDente numero={sel} dente={dentes[sel]} onMarcar={marcar} />
            <Orcamento itens={ficha.orcamento} pagamentos={ficha.pagamentos} />
            <Historico itens={ficha.historico} />
          </aside>
        </div>
      )}
      {aba === 'Resumo' && (
        <section style={cartao}>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '10px 24px', fontSize: 15 }}>
            <dt style={{ color: '#52605D' }}>Nome</dt><dd style={{ margin: 0 }}>{p.nome}</dd>
            <dt style={{ color: '#52605D' }}>CPF</dt><dd style={{ margin: 0 }}>{formatarCpf(p.cpf)}</dd>
            <dt style={{ color: '#52605D' }}>Nascimento</dt><dd style={{ margin: 0 }}>{p.nascimento ? `${d}/${m}/${a} (${idadeEm(p.nascimento, hojeSP())} anos)` : 'Não informado'}</dd>
            <dt style={{ color: '#52605D' }}>WhatsApp</dt><dd style={{ margin: 0 }}>{formatarTelefone(p.telefone) || 'Não informado'}</dd>
            {p.responsavel && <><dt style={{ color: '#52605D' }}>Responsável</dt><dd style={{ margin: 0 }}>{p.responsavel}</dd></>}
            <dt style={{ color: '#52605D' }}>Alergias</dt><dd style={{ margin: 0 }}><Alergia p={p} /></dd>
          </dl>
        </section>
      )}
      {aba === 'Orçamento' && <Orcamento itens={ficha.orcamento} pagamentos={ficha.pagamentos} />}
      {aba === 'Histórico' && <Historico itens={ficha.historico} />}
      {aba === 'Financeiro' && (
        <section style={cartao}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 600 }}>Pagamentos</h2>
          {ficha.pagamentos.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#52605D' }}>Nenhum pagamento ainda.</p>}
          {ficha.pagamentos.map(g => (
            <div key={g.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderTop: '1px solid #EDF1EF', fontSize: 14 }}>
              <span style={{ color: '#52605D' }}>{formatarData(hojeSP(new Date(g.pago_em)))}</span>
              <span style={{ fontWeight: 600 }}>{formatarMoeda(g.valor_centavos)}</span>
            </div>
          ))}
        </section>
      )}
      </div>
    </>
  )
}
