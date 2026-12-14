import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'

const campo = { font: 'inherit', minHeight: 44, border: '1px solid #D6DEDA', borderRadius: 10, padding: '0 14px', boxSizing: 'border-box', width: '100%' } as const

export function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState(false)
  const [enviando, setEnviando] = useState(false)

  async function entrar(e: FormEvent) {
    e.preventDefault()
    setEnviando(true)
    setErro(false)
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha })
    setEnviando(false)
    if (error) setErro(true)
    else navigate('/painel')
  }

  return (
    <div style={{ fontFamily: 'Inter, system-ui, sans-serif', color: '#1B1C1E', background: '#F6F7F4', minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 16 }}>
      <form onSubmit={entrar} style={{ background: '#FFFFFF', border: '1px solid #D6DEDA', borderRadius: 16, padding: 32, width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', gap: 16, boxSizing: 'border-box' }}>
        <h1 style={{ margin: 0, fontFamily: 'Fraunces, serif', fontSize: 24, fontWeight: 600 }}>Clara · Painel</h1>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>E-mail
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} required style={campo} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14 }}>Senha
          <input type="password" value={senha} onChange={e => setSenha(e.target.value)} required style={campo} />
        </label>
        {erro && <p role="alert" style={{ margin: 0, color: '#9B2C2C', fontSize: 14 }}>E-mail ou senha incorretos.</p>}
        <button type="submit" disabled={enviando} style={{ font: 'inherit', fontWeight: 600, background: '#155B54', color: '#FFFFFF', border: 0, borderRadius: 10, minHeight: 44 }}>Entrar</button>
        <p style={{ margin: 0, fontSize: 13, color: '#52605D' }}>Por segurança, a sessão encerra após 30 minutos sem uso.</p>
      </form>
    </div>
  )
}
