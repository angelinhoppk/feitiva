import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

export function useSessao(): { carregando: boolean; sessao: Session | null } {
  const [estado, setEstado] = useState<{ carregando: boolean; sessao: Session | null }>({ carregando: true, sessao: null })
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEstado({ carregando: false, sessao: data.session }))
    const { data } = supabase.auth.onAuthStateChange((_e, sessao) => setEstado({ carregando: false, sessao }))
    return () => data.subscription.unsubscribe()
  }, [])
  return estado
}
