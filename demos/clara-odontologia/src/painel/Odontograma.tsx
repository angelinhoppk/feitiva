import { useRef } from 'react'
import type { Dente, EstadoDente } from './dadosPacientes'

export const DENTES_SUPERIOR = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
export const DENTES_INFERIOR = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38]

type Visual = EstadoDente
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
  const infantil = selecionado >= 50
  const anterior = useRef([36, 75])
  function trocar(proxima: boolean) {
    anterior.current[Number(infantil)] = selecionado
    onSelecionar(anterior.current[Number(proxima)])
  }
  return (
    <section className="dental-chart" style={{ flex: '3 1 600px', minWidth: 0, background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Odontograma</h2>
        <div role="group" aria-label="Dentição" className="escolha-denticao">
          <button type="button" aria-pressed={!infantil} onClick={()=>trocar(false)}>Permanente · 32</button>
          <button type="button" aria-pressed={infantil} onClick={()=>trocar(true)}>Infantil · 20</button>
        </div>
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
      <div className="lados-fdi"><span>← Direita</span><span>do paciente</span><span>Esquerda →</span></div>
      <Arcadas dentes={dentes} selecionado={selecionado} onSelecionar={onSelecionar}/>
      <p style={{ margin: 0, fontSize: 13, color: '#52605D' }}>Numeração FDI · {infantil ? 'Dentes de leite' : 'Dentes permanentes'}. Selecione um dente para atualizar o tratamento.</p>
    </section>
  )
}

interface PainelProps {
  numero: number
  dente?: Dente
  onMarcar: (estado: 'realizado' | 'planejado' | 'saudavel') => void
}

export function PainelDente({ numero, dente, onMarcar }: PainelProps) {
  const [, , , , rotulo, cor] = VISUAL[dente?.estado ?? 'saudavel']
  return (
    <section className="dental-chart" style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p style={{ margin: 0, fontSize: 13, color: '#52605D' }}>Dente selecionado</p>
      <h2 style={{ margin: 0, fontSize: 22, fontWeight: 600 }}>Dente {numero}</h2>
      <span style={{ alignSelf: 'flex-start', fontSize: 13, fontWeight: 600, color: cor, border: `1px solid ${cor}`, borderRadius: 999, padding: '4px 12px' }}>
        {rotulo[0].toUpperCase() + rotulo.slice(1)}
      </span>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{dente?.nota || 'Nada registrado neste dente.'}</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {dente?.estado !== 'realizado' && <button type="button" onClick={() => onMarcar('realizado')} style={{ font: 'inherit', fontSize: 13, fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0, borderRadius: 8, padding: '0 14px', minHeight: 40 }}>Marcar como realizado</button>}
        <button type="button" onClick={() => onMarcar(dente?.estado === 'planejado' ? 'saudavel' : 'planejado')} className="cl-light">
          {dente?.estado === 'planejado' ? 'Desmarcar como planejado' : dente?.estado === 'realizado' ? 'Desmarcar como realizado' : 'Planejar tratamento'}
        </button>
        {dente?.estado === 'planejado' && <small>Ao desmarcar, o dente volta para Saudável e mantém as anotações.</small>}
        {dente?.estado==='realizado' && <small>Ao desmarcar, o tratamento volta para Planejado.</small>}
      </div>
    </section>
  )
}

// Centro da coroa e posição externa da etiqueta na imagem de 1024 × 1536.
// Ordem do incisivo central ao terceiro molar. A direita da imagem é a esquerda do paciente.
const superior = [[453,74,451,-32],[363,96,337,-9],[287,144,221,40],[235,222,133,133],[193,304,68,227],[155,409,3,349],[121,532,-33,494],[105,656,-47,654]]
const inferior = [[469,1428,459,1572],[386,1409,354,1549],[313,1362,252,1494],[265,1292,162,1414],[220,1210,92,1317],[186,1120,24,1194],[137,1005,-23,1044],[106,866,-47,864]]
const leite = [55,54,53,52,51,61,62,63,64,65,85,84,83,82,81,71,72,73,74,75]
const leiteSup = [[461,104,449,-31],[349,143,303,2],[232,215,148,91],[145,343,19,238],[116,511,-44,485]]
const leiteInf = [[461,1382,449,1568],[352,1347,305,1536],[249,1275,144,1436],[163,1143,21,1257],[120,965,-43,990]]
const permanentes = ['Incisivo central','Incisivo lateral','Canino','Primeiro pré-molar','Segundo pré-molar','Primeiro molar','Segundo molar','Terceiro molar']
function Arcadas({dentes,selecionado,onSelecionar}:Props){
  const infantil=selecionado>=50
  const nomes=infantil ? ['Incisivo central','Incisivo lateral','Canino','Primeiro molar','Segundo molar'] : permanentes
  const atual=VISUAL[dentes[selecionado]?.estado ?? 'saudavel']
  return <div className="arcadas">
    <img className="gengiva" src={infantil?'/infantil.webp':'/arcadas.webp'} width="1024" height="1536" alt="" draggable={false}/>
    <div className="arc-centro">
      <small>Superior</small>
      <div className="arc-info">
        <strong>Dente {selecionado}</strong>
        <span>{nomes[selecionado%10-1]}</span>
        <b style={{color:atual[5]}}>{atual[4]}</b>
      </div>
      <small>Inferior</small>
    </div>
    {(infantil?leite:[...DENTES_SUPERIOR,...DENTES_INFERIOR]).map(n=>{
      const quadrante=Math.floor(n/10), lado=[1,4,5,8].includes(quadrante)?-1:1, inf=[3,4,7,8].includes(quadrante), tipo=n%10
      const [x,y,nx,ny]=(infantil ? (inf?leiteInf:leiteSup) : (inf?inferior:superior))[tipo-1]
      const estado:Visual=dentes[n] ? dentes[n].estado : 'saudavel'
      const [simbolo,,,,rotulo,cor]=VISUAL[estado]
      const tamanho = infantil ? [99,113,130,155,180][tipo-1] : (inf ? [86,90,94,100,104,119,149,150] : [105,93,98,104,104,135,143,144])[tipo-1]
      const pos = (a:number,b:number) => ({left:((lado===1?1024-a:a)+90)/12.04+'%',top:(b+80)/16.96+'%'})
      const ativo = n===selecionado
      return <div key={n} className="peca">
        <button className="coroa" type="button" aria-pressed={ativo}
          aria-label={`Dente ${n}, ${rotulo}`} title={`${n} · ${nomes[tipo-1]} · ${rotulo}`}
          onClick={()=>onSelecionar(n)} style={{...pos(x,y),width:tamanho/12.04+'%',color:cor}}>
          <span className="marca-dental" data-estado={estado} aria-hidden="true" style={{background:cor}}>{simbolo}</span>
        </button>
        <span aria-hidden="true" className="numero-fdi" onClick={()=>onSelecionar(n)} style={pos(nx,ny)}>{n}</span>
      </div>
    })}
  </div>
}
