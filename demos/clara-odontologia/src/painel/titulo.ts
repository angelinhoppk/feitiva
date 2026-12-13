import { useEffect } from 'react'

const TELAS: [string, string][] = [
  ['/painel/relatorios', 'Relatórios'],
  ['/painel/financeiro', 'Financeiro'],
  ['/painel/pacientes', 'Pacientes'],
  ['/painel/agenda', 'Agenda'],
  ['/painel', 'Início'],
]

// Título da aba por tela (a ficha troca pelo nome do paciente quando carrega)
export function tituloDaTela(pathname: string): string {
  if (/^\/painel\/pacientes\/[^/]+/.test(pathname)) return 'Ficha do paciente'
  const t = TELAS.find(([to]) => pathname === to || pathname.startsWith(to + '/'))
  return t ? t[1] : 'Painel'
}

export function useTitulo(titulo: string | null | undefined, sufixo = 'Painel da Clara (demonstração)') {
  useEffect(() => { if (titulo) document.title = `${titulo} · ${sufixo}` }, [titulo, sufixo])
}
