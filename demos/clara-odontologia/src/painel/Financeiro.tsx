import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatarMoeda, hojeSP } from '../lib/datas'
import { carregarFinanceiro, type DadosFinanceiro, type Forma } from './dadosFinanceiro'

const FORMA: Record<Forma, string> = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' }
const cartao = { background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16 } as const
const botaoPri = { font: 'inherit', fontSize: 13, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0, borderRadius: 8, padding: '0 14px', minHeight: 36 } as const
const dataBr = (ts: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(ts))

export function Financeiro() {
  const [forma, setForma] = useState<Forma | 'todas'>('todas')
  const [dados, setDados] = useState<DadosFinanceiro | null>(null)
  const [erro, setErro] = useState(false)

  const carregar = useCallback(() => {
    setErro(false)
    setDados(null)
    carregarFinanceiro(...(hojeSP().split('-').slice(0, 2).map(Number) as [number, number])).then(setDados, () => setErro(true))
  }, [])
  useEffect(carregar, [carregar])

  if (erro) return (
    <div role="alert">
      <p>Não foi possível carregar.</p>
      <button type="button" onClick={carregar} style={botaoPri}>Tentar de novo</button>
    </div>
  )
  if (!dados) return <p style={{ color: '#52605D' }}>Carregando…</p>

  const visiveis = dados.pagamentos.filter(p => forma === 'todas' || p.forma === forma)
  const subtotal = visiveis.reduce((t,p)=>t+p.valor_centavos,0)
  return (
    <>
      <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Financeiro</h1>
      <div className="balance" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
        {[['Recebido hoje', dados.recebidoHoje], ['Recebido no mês', dados.recebidoMes]].map(([r, v]) => (
          <div key={r} style={{ ...cartao, padding: 18, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 13, color: '#52605D' }}>{r}</span>
            <span style={{ fontSize: 30, fontWeight: 600 }}>{formatarMoeda(v as number)}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <section className="ledger" style={{ ...cartao, flex: '2 1 420px', minWidth: 0, padding: 20 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 600 }}>Pagamentos do mês</h2>
          <div className="filters" role="group" aria-label="Forma de pagamento">
            {(['todas','pix','cartao','dinheiro'] as const).map(f=>
              <button key={f} type="button" aria-pressed={forma===f} onClick={()=>setForma(f)}>{f==='todas'?'Todas':f==='pix'?'Via Pix':f==='cartao'?'No cartão':'Em dinheiro'}</button>)}
          </div>
          <p className="subtotal" role="status">{visiveis.length} {visiveis.length===1?'pagamento':'pagamentos'} · {formatarMoeda(subtotal)}</p>
          {!visiveis.length && dados.pagamentos.length>0 && <p>Nenhum pagamento com essa forma.</p>}
          {dados.pagamentos.length === 0 && <p style={{ margin: 0, color: '#52605D' }}>Nenhum pagamento no mês.</p>}
          {visiveis.map(p => (
            <div className="payment" key={p.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '10px 0', borderTop: '1px solid #EDF1EF', fontSize: 14 }}>
              <span style={{ width: 48, color: '#52605D' }}>{dataBr(p.pago_em)}</span>
              <span style={{ flex: '1 1 140px' }}>{p.nome}</span>
              <span style={{ color: '#52605D' }}>{FORMA[p.forma]}</span>
              <span style={{ fontWeight: 600 }}>{formatarMoeda(p.valor_centavos)}</span>
            </div>
          ))}
        </section>
        <section style={{ ...cartao, flex: '1 1 280px', minWidth: 0, padding: 20 }}>
          <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 600 }}>Saldos em aberto</h2>
          {dados.devedores.length === 0 && <p style={{ margin: 0, color: '#52605D' }}>Nenhum saldo em aberto.</p>}
          {dados.devedores.map(d => (
            <div key={d.pacienteId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '10px 0', borderTop: '1px solid #EDF1EF', fontSize: 14 }}>
              <Link to={`/painel/pacientes/${d.pacienteId}`} style={{ color: '#155B54', fontWeight: 500 }}>{d.nome}</Link>
              <span style={{ fontWeight: 600 }}>{formatarMoeda(d.devendo)}</span>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
