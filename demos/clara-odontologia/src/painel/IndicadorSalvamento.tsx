import type { EstadoSalvamento } from './useSalvamento'

const TEXTO: Record<EstadoSalvamento, string> = {
  ocioso: '',
  salvando: 'Salvando…',
  salvo: 'Salvo',
  falhou: 'Não foi possível salvar',
}

export function IndicadorSalvamento({ estado }: { estado: EstadoSalvamento }) {
  return (
    <span role="status" style={{ fontSize: 13, color: estado === 'falhou' ? '#9B2C2C' : '#52605D' }}>
      {TEXTO[estado]}
    </span>
  )
}
