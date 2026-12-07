import type { Dente, EstadoDente } from './dadosPacientes'

export const DENTES_SUPERIOR = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
export const DENTES_INFERIOR = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]

type Visual = EstadoDente | 'saudavel'
// [símbolo, fundo, borda, cor do símbolo, nome, cor do status]
export const VISUAL: Record<Visual, [string, string, string, string, string, string]> = {
  existente: ['■', '#E9ECEA', '1px solid #58615F', '#1B1C1E', 'existente', '#58615F'],
  planejado: ['○', '#FFFFFF', '2px dashed #285B84', '#285B84', 'planejado', '#285B84'],
  realizado: ['✓', '#246547', '1px solid #246547', '#FFFFFF', 'realizado', '#246547'],
  ausente: ['×', '#FFFFFF', '1px solid #D6DEDA', '#9AA5A2', 'ausente', '#58615F'],
  saudavel: ['·', '#FFFFFF', '1px solid #D6DEDA', '#1B1C1E', 'saudável', '#52605D'],
}

const LEGENDA: [EstadoDente, string][] = [['existente', 'Existente'], ['planejado', 'Planejado'], ['realizado', 'Realizado'], ['ausente', 'Ausente']]

interface Props {
  dentes: Record<number, Dente>
  selecionado: number
  onSelecionar: (n: number) => void
}

export function Odontograma({ dentes, selecionado, onSelecionar }: Props) {
  return (
    <section style={{ flex: '3 1 600px', minWidth: 0, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Odontograma · dentição permanente (FDI)</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 13, color: '#52605D' }}>
          {LEGENDA.map(([estado, rotulo]) => {
            const [simbolo, fundo, borda, cor] = VISUAL[estado]
            return (
              <span key={estado} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 5, background: fundo, border: borda, fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', color: cor, boxSizing: 'border-box' }}>{simbolo}</span>
                {rotulo}
              </span>
            )
          })}
        </div>
      </div>
      {([['Superior', DENTES_SUPERIOR], ['Inferior', DENTES_INFERIOR]] as const).map(([nome, lista]) => (
        <div key={nome} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span style={{ fontSize: 12, color: '#52605D', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{nome}</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(16, minmax(0, 1fr))', gap: 6 }}>
            {lista.map((n, i) => {
              const [simbolo, fundo, borda, cor, rotulo] = VISUAL[dentes[n]?.estado ?? 'saudavel']
              return (
                <button key={n} type="button" onClick={() => onSelecionar(n)} aria-label={`Dente ${n}, ${rotulo}`}
                  style={{ font: 'inherit', cursor: 'pointer', minHeight: 64, borderRadius: 10, background: fundo, border: borda, boxShadow: n === selecionado ? '0 0 0 3px #155B54' : 'none', color: cor, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, padding: 4, marginLeft: i === 8 ? 10 : 0 }}>
                  <span style={{ fontSize: 16, lineHeight: 1 }}>{simbolo}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{n}</span>
                </button>
              )
            })}
          </div>
        </div>
      ))}
      <p style={{ margin: 0, fontSize: 13, color: '#52605D' }}>Clique num dente para ver e lançar o que foi feito.</p>
    </section>
  )
}

interface PainelProps {
  numero: number
  dente?: Dente
  onMarcar: (estado: 'realizado' | 'planejado') => void
}

export function PainelDente({ numero, dente, onMarcar }: PainelProps) {
  const [, , , , rotulo, cor] = VISUAL[dente?.estado ?? 'saudavel']
  return (
    <section style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: 0, fontSize: 13, color: '#52605D' }}>Dente selecionado</p>
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Dente {numero}</h2>
      <span style={{ alignSelf: 'flex-start', fontSize: 13, fontWeight: 600, color: cor, border: `1px solid ${cor}`, borderRadius: 999, padding: '4px 12px' }}>
        {rotulo[0].toUpperCase() + rotulo.slice(1)}
      </span>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{dente?.nota || 'Nada registrado neste dente.'}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" onClick={() => onMarcar('realizado')} style={{ font: 'inherit', fontSize: 13, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0, borderRadius: 8, padding: '0 14px', minHeight: 40 }}>Marcar como realizado</button>
        <button type="button" onClick={() => onMarcar('planejado')} style={{ font: 'inherit', fontSize: 13, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 8, padding: '0 14px', minHeight: 40 }}>Planejar tratamento</button>
      </div>
    </section>
  )
}
