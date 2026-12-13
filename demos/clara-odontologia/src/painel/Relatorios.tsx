import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { hojeSP } from '../lib/datas'
import { carregarRelatorio, type DadosRelatorio } from './dadosFinanceiro'
import { mesDe, relatorioMes } from './calculosFinanceiro'

const cartao = { background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20 } as const
const botaoSec = { font: 'inherit', fontSize: 13, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 8, padding: '0 14px', minHeight: 36 } as const
const botaoPri = { ...botaoSec, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0 } as const
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const SEM_DADO = <span style={{ fontSize: 16, color: '#52605D' }}>Sem dados no período</span>

function Card({ titulo, escopo, children }: { titulo: string; escopo?: string; children: ReactNode }) {
  return (
    <section style={{ ...cartao, flex: '1 1 260px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
      <h2 style={{ margin: 0, fontSize: 14, fontWeight: 500, color: '#52605D' }}>{titulo}</h2>
      {escopo && <span style={{ fontSize: 12, color: '#52605D' }}>{escopo}</span>}
      {children}
    </section>
  )
}
const Numero = ({ children }: { children: ReactNode }) => <span style={{ fontSize: 30, fontWeight: 600 }}>{children}</span>

export function Relatorios() {
  const [dados, setDados] = useState<DadosRelatorio | null>(null)
  const [erro, setErro] = useState(false)
  const [[ano, mes], setPeriodo] = useState(() => hojeSP().split('-').slice(0, 2).map(Number))

  const carregar = useCallback(() => {
    setErro(false)
    setDados(null)
    carregarRelatorio().then(setDados, () => setErro(true))
  }, [])
  useEffect(carregar, [carregar])

  const mover = (n: number) => setPeriodo(([a, m]) => {
    const t = a * 12 + (m - 1) + n
    return [Math.floor(t / 12), (t % 12) + 1]
  })

  if (erro) return (
    <div role="alert">
      <p>Não foi possível carregar.</p>
      <button type="button" onClick={carregar} style={botaoPri}>Tentar de novo</button>
    </div>
  )
  if (!dados) return <p style={{ color: '#52605D' }}>Carregando…</p>

  const chave = `${ano}-${String(mes).padStart(2, '0')}`
  const periodo = `${MESES[mes - 1]} de ${ano}`
  const r = relatorioMes(dados.consultas, dados.pedidos, dados.itens, dados.pacientes, hojeSP(), chave)
  const origens = Object.entries(r.porOrigem).sort((a, b) => b[1] - a[1])
  const maxOrigem = origens[0]?.[1] ?? 1

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>Relatórios</h1>
        <div className="period">
          <button type="button" onClick={() => mover(-1)} style={botaoSec}>Mês anterior</button>
          <span aria-live="polite" style={{ minWidth: 130, textAlign: 'center', fontWeight: 500 }}>{periodo}</span>
          <button type="button" onClick={() => mover(1)} style={botaoSec}>Próximo mês</button>
        </div>
      </div>
      <h2 className="group-label">No mês selecionado</h2>
      <div className="reports">
        <Card titulo="Faltas" escopo={`Mês: ${periodo}`}>
          {dados.consultas.some(c => mesDe(c.inicio) === chave) ? <Numero>{r.faltas}</Numero> : SEM_DADO}
        </Card>
        <Card titulo="Origem dos pedidos" escopo={`Mês: ${periodo}`}>
          {origens.length === 0 && SEM_DADO}
          {origens.map(([origem, n]) => (
            <div key={origem} style={{ fontSize: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>{origem}</span><span style={{ fontWeight: 600 }}>{n}</span></div>
              <div style={{ height: 6, borderRadius: 3, background: '#EDF1EF' }}>
                <div style={{ height: 6, borderRadius: 3, background: '#155B54', width: `${(n / maxOrigem) * 100}%` }} />
              </div>
            </div>
          ))}
        </Card>
      </div>
      <h2 className="group-label">Visão geral da clínica</h2>
      <div className="reports general">
        <Card titulo="Itens de orçamento aprovados" escopo="Todos os períodos">
          <Numero>{r.orcamentosAprovados} de {r.orcamentosApresentados}</Numero>
        </Card>
        <Card titulo="Pacientes sem retorno" escopo="Situação de hoje">
          {dados.consultas.length === 0 ? SEM_DADO : <Numero>{r.semRetorno.length}</Numero>}
          {r.semRetorno.map(p => (
            <Link key={p.id} to={`/painel/pacientes/${p.id}`} style={{ color: '#155B54', fontWeight: 500, fontSize: 14 }}>{p.nome}</Link>
          ))}
        </Card>

      </div>
    </>
  )
}
