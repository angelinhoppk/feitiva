import { useCallback, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { cpfValido, emailValido, limparCpf, normalizarTelefone } from '../lib/validacao'
import { diaBloqueado } from '../lib/datas'
import { Turnstile } from './Turnstile'

export const TRATAMENTOS = ['Avaliação', 'Limpeza', 'Clareamento', 'Implante', 'Alinhadores', 'Canal']
const TEXTO_CONSENTIMENTO = 'Concordo com o uso dos meus dados para agendar (ver Política de Privacidade)'
const ERROS_DIA = { passado: 'Escolha uma data a partir de hoje', domingo: 'Não atendemos aos domingos', feriado: 'Não atendemos em feriados' }
const MOTIVOS: Record<string, string> = {
  pedido_aberto: 'Você já tem um pedido aguardando confirmação. Vamos te chamar no WhatsApp.',
  limite_telefone: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.',
  limite_ip: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.',
  dia_bloqueado: 'Esse dia não está disponível. Escolha outro.',
  dados_invalidos: 'Confira os dados e tente de novo.',
  captcha_invalido: 'Não conseguimos confirmar que você não é um robô. Recarregue a página.',
}
const ERRO_REDE = 'Não foi possível enviar agora. Tente de novo.'

const campo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 500 }
const entrada: CSSProperties = { font: 'inherit', padding: 12, border: '1px solid #D6DEDA', borderRadius: 10, background: '#FFFFFF', minHeight: 46, boxSizing: 'border-box' }
const erroEstilo: CSSProperties = { color: '#A52D35', fontSize: 13, fontWeight: 400 }

// build de produção sem as variáveis: não posta para "undefined/..."; avisa no console uma vez
let avisouConfig = false
function configFaltando() {
  const falta = import.meta.env.PROD && (!import.meta.env.VITE_FUNCTIONS_URL || !import.meta.env.VITE_TURNSTILE_SITE_KEY)
  if (falta && !avisouConfig) {
    avisouConfig = true
    console.error('Clara: faltam VITE_FUNCTIONS_URL e/ou VITE_TURNSTILE_SITE_KEY no build de produção')
  }
  return falta
}

const mascaraCpf = (s: string) =>
  limparCpf(s).slice(0, 11).replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d)/, '.$1-$2')

export function FormAgendamento() {
  const chave = useRef(crypto.randomUUID())
  const enviando = useRef(false)
  const [v, setV] = useState({ tratamento: 'Avaliação', nome: '', cpf: '', email: '', telefone: '', dia: '', periodo: 'manha', site_url: '' })
  const [consentiu, setConsentiu] = useState(false)
  const [token, setToken] = useState('')
  const [widget, setWidget] = useState(0)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [travado, setTravado] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const onToken = useCallback((t: string) => setToken(t), [])
  const semConfig = configFaltando()

  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }))
  const bloqueio = v.dia ? diaBloqueado(v.dia) : false
  const erroDia = bloqueio ? ERROS_DIA[bloqueio] : erros.dia

  // token do Turnstile é de uso único: após falha, descarta e remonta o widget para obter um novo
  function falhou(texto: string) {
    setAviso({ ok: false, texto })
    setToken('')
    setWidget((n) => n + 1)
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (enviando.current || semConfig) return
    const telefone = normalizarTelefone(v.telefone)
    const novos: Record<string, string> = {}
    if (!v.nome.trim()) novos.nome = 'Informe seu nome'
    if (!cpfValido(v.cpf)) novos.cpf = 'CPF inválido'
    if (!emailValido(v.email)) novos.email = 'E-mail inválido'
    if (!telefone) novos.telefone = 'WhatsApp inválido'
    if (!v.dia || bloqueio) novos.dia = v.dia ? ERROS_DIA[bloqueio as keyof typeof ERROS_DIA] : 'Escolha uma data a partir de hoje'
    setErros(novos)
    if (Object.keys(novos).length) return

    enviando.current = true
    setTravado(true)
    setAviso(null)
    try {
      const r = await fetch(`${import.meta.env.VITE_FUNCTIONS_URL}/solicitar-agendamento`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          nome: v.nome.trim(), cpf: limparCpf(v.cpf), email: v.email.trim(), telefone, tratamento: v.tratamento,
          dia: v.dia, periodo: v.periodo, chave: chave.current, turnstileToken: token, site_url: v.site_url,
          consentimento: { versao: 'form-2026-12-06', texto: TEXTO_CONSENTIMENTO, aceito_em: new Date().toISOString() },
        }),
      })
      const corpo = await r.json()
      if (corpo?.ok === true) setAviso({ ok: true, texto: 'Pedido enviado! A clínica confirma o horário pelo WhatsApp.' })
      else falhou(MOTIVOS[corpo?.motivo] ?? ERRO_REDE)
    } catch {
      falhou(ERRO_REDE)
    } finally {
      enviando.current = false
      setTravado(false)
    }
  }

  if (aviso?.ok) return <p role="status" style={{ flex: '1 1 480px', margin: 0, fontSize: 18, fontWeight: 600, color: '#155B54' }}>{aviso.texto}</p>

  return (
    <form onSubmit={enviar} noValidate style={{ flex: '1 1 480px', minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, background: '#F6F7F4', border: '1px solid #D6DEDA', borderRadius: 20, padding: 28 }}>
      <label style={{ ...campo, gridColumn: '1 / -1' }}>Tratamento
        <select value={v.tratamento} onChange={set('tratamento')} style={entrada}>{TRATAMENTOS.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label style={campo}>Seu nome
        <input type="text" value={v.nome} onChange={set('nome')} autoComplete="name" style={entrada} />
        {erros.nome && <span style={erroEstilo}>{erros.nome}</span>}
      </label>
      <label style={campo}>CPF
        <input type="text" inputMode="numeric" placeholder="000.000.000-00" value={v.cpf} onChange={(e) => setV((s) => ({ ...s, cpf: mascaraCpf(e.target.value) }))} style={entrada} />
        {erros.cpf && <span style={erroEstilo}>{erros.cpf}</span>}
      </label>
      <label style={campo}>E-mail
        <input type="email" value={v.email} onChange={set('email')} autoComplete="email" style={entrada} />
        {erros.email && <span style={erroEstilo}>{erros.email}</span>}
      </label>
      <label style={campo}>WhatsApp
        <input type="tel" placeholder="(11) 90000-0000" value={v.telefone} onChange={set('telefone')} autoComplete="tel" style={entrada} />
        {erros.telefone && <span style={erroEstilo}>{erros.telefone}</span>}
      </label>
      <label style={campo}>Dia preferido
        <input type="date" value={v.dia} onChange={set('dia')} style={entrada} />
        {erroDia && <span style={erroEstilo}>{erroDia}</span>}
      </label>
      <label style={campo}>Período
        <select value={v.periodo} onChange={set('periodo')} style={entrada}>
          <option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option>
        </select>
      </label>
      <input type="text" name="site_url" value={v.site_url} onChange={set('site_url')} aria-hidden="true" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 }} />
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, gridColumn: '1 / -1' }}>
        <input type="checkbox" checked={consentiu} onChange={(e) => setConsentiu(e.target.checked)} style={{ marginTop: 3 }} />
        <span>Concordo com o uso dos meus dados para agendar (ver <Link to="/privacidade">Política de Privacidade</Link>)</span>
      </label>
      <div style={{ gridColumn: '1 / -1' }}><Turnstile key={widget} onToken={onToken} /></div>
      {(aviso || semConfig) && <p role="alert" style={{ ...erroEstilo, gridColumn: '1 / -1', margin: 0, fontSize: 14 }}>{aviso?.texto ?? ERRO_REDE}</p>}
      <button type="submit" disabled={!consentiu || !token || travado} style={{ gridColumn: '1 / -1', font: 'inherit', fontWeight: 600, fontSize: 16, background: consentiu && token && !travado ? '#155B54' : '#7C9A94', color: '#FFFFFF', border: 0, borderRadius: 12, padding: 16, minHeight: 52, cursor: consentiu && token && !travado ? 'pointer' : 'not-allowed' }}>
        {travado ? 'Enviando…' : 'Enviar pedido de avaliação'}
      </button>
      {import.meta.env.VITE_DEMO_ABERTA === 'true' && (
        <p style={{ gridColumn: '1 / -1', margin: 0, fontSize: 13, color: '#805500' }}>Demonstração: use dados fictícios. O que for enviado aparece no painel de teste.</p>
      )}
    </form>
  )
}
