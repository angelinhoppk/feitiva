import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useSessao } from './sessao'

export function RotaProtegida({ children }: { children: ReactNode }) {
  const { carregando, sessao } = useSessao()
  if (carregando) return null
  if (!sessao) return <Navigate to="/painel/login" replace />
  return <>{children}</>
}
