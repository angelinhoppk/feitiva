import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { formatarData, hojeSP, idadeEm } from '../lib/datas'
import { carregarFicha, salvarDente, type Dente, type Ficha as FichaDados, type Paciente } from './dadosPacientes'
import { IndicadorSalvamento } from './IndicadorSalvamento'
import { Odontograma, PainelDente } from './Odontograma'
import { Orcamento } from './Orcamento'
import { useSalvamento } from './useSalvamento'

const ABAS = ['Resumo', 'Odontograma', 'Orçamento', 'Histórico', 'Anamnese', 'Financeiro']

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
  const { estado, executar } = useSalvamento()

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
  const marcar = (novo: 'realizado' | 'planejado') =>
    executar(() => salvarDente(p.id, sel, novo)).then(
      () => setDentes(d => ({ ...d, [sel]: { numero: sel, estado: novo, nota: d[sel]?.nota ?? null } })),
      () => {},
    )

  const [a, m, d] = (p.nascimento ?? '').split('-')
  const detalhes = [
    p.nascimento && `${idadeEm(p.nascimento, hojeSP())} anos · nasc. ${d}/${m}/${a}`,
    p.telefone,
    p.responsavel && `Resp.: ${p.responsavel}`,
  ].filter(Boolean).join(' · ')

  return (
    <>
      <section style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center', justifyContent: 'space-between' }}>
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

      <nav style={{ display: 'flex', flexWrap: 'wrap', gap: 4, borderBottom: '1px solid #D6DEDA' }}>
        {ABAS.map(aba => aba === 'Odontograma'
          ? <span key={aba} aria-current="page" style={{ padding: '12px 16px', fontSize: 15, fontWeight: 600, color: '#155B54', borderBottom: '2px solid #155B54' }}>{aba}</span>
          : <span key={aba} style={{ padding: '12px 16px', fontSize: 15 }}>{aba}</span>)}
      </nav>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' }}>
        <Odontograma dentes={dentes} selecionado={sel} onSelecionar={setSel} />
        <aside style={{ flex: '1 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 20 }}>
          <PainelDente numero={sel} dente={dentes[sel]} onMarcar={marcar} />
          <Orcamento itens={ficha.orcamento} pagamentos={ficha.pagamentos} />
          <section style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20 }}>
            <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 600 }}>Histórico</h2>
            {ficha.historico.length === 0 && <p style={{ margin: 0, fontSize: 14, color: '#52605D' }}>Nenhum atendimento ainda.</p>}
            {ficha.historico.map(h => (
              <div key={h.id} style={{ padding: '8px 0', borderTop: '1px solid #EDF1EF' }}>
                <div style={{ fontSize: 13, color: '#52605D' }}>{formatarData(hojeSP(new Date(h.inicio)))}</div>
                <div style={{ fontSize: 14 }}>{h.procedimento}{h.dente ? ` · dente ${h.dente}` : ''}{h.status === 'cancelado' ? ' (cancelada)' : ''}</div>
              </div>
            ))}
          </section>
        </aside>
      </div>
    </>
  )
}
