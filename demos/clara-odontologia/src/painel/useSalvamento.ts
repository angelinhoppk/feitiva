import { useCallback, useState } from 'react'

export type EstadoSalvamento = 'ocioso' | 'salvando' | 'salvo' | 'falhou'

export function useSalvamento() {
  const [estado, setEstado] = useState<EstadoSalvamento>('ocioso')
  const executar = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setEstado('salvando')
    try {
      const r = await fn()
      setEstado('salvo')
      return r
    } catch (e) {
      setEstado('falhou')
      throw e
    }
  }, [])
  return { estado, executar }
}
