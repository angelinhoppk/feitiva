import { formatarMoeda } from '../lib/datas'
import { contaNoOrcamento, saldoPaciente } from './calculosFinanceiro'
import type { ItemOrcamento, Pagamento, SituacaoItem } from './dadosPacientes'

const SITUACAO: Record<SituacaoItem, [string, string]> = {
  aprovado: ['Aprovado', '#285B84'],
  realizado: ['Realizado', '#246547'],
  pendente: ['Pendente', '#805500'],
  recusado: ['Recusado', '#58615F'],
}

export function Orcamento({ itens, pagamentos }: { itens: ItemOrcamento[]; pagamentos: Pagamento[] }) {
  const aprovados = itens.filter(contaNoOrcamento).length
  const { total, pago } = saldoPaciente(itens, pagamentos)
  return (
    <section style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>Orçamento aprovado</h2>
        <span style={{ fontSize: 13, color: '#52605D' }}>{aprovados} de {itens.length} itens</span>
      </div>
      {itens.map(i => {
        const [texto, cor] = SITUACAO[i.situacao]
        return (
          <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderTop: '1px solid #EDF1EF', fontSize: 14 }}>
            <span>{i.descricao}{i.dente ? ` · dente ${i.dente}` : ''}</span>
            <span style={{ color: cor, fontWeight: 500, whiteSpace: 'nowrap' }}>{texto}</span>
          </div>
        )
      })}
      <div style={{ paddingTop: 12, borderTop: '1px solid #D6DEDA', fontSize: 14, color: '#52605D' }}>
        Pago {formatarMoeda(pago)} de {formatarMoeda(total)}
      </div>
    </section>
  )
}
