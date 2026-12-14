import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { cpfValido, emailValido, limparCpf, normalizarTelefone } from '../lib/validacao'
import { diaBloqueado, formatarData, hojeSP } from '../lib/datas'
import { Turnstile } from './Turnstile'

export const TRATAMENTOS = ['Avaliação', 'Limpeza', 'Clareamento', 'Implante', 'Alinhadores', 'Canal']
const TEXTO_CONSENTIMENTO = 'Concordo com o uso dos meus dados para agendar (ver Política de Privacidade)'
const ERROS_DIA = { passado: 'Escolha uma data a partir de hoje', domingo: 'Não atendemos aos domingos', feriado: 'Não atendemos em feriados' }
const PERIODOS: Record<string, string> = { manha: 'manhã', tarde: 'tarde', noite: 'noite' }
const MOTIVOS: Record<string, string> = {
  pedido_aberto: 'Você já tem um pedido aguardando confirmação. Vamos te chamar no WhatsApp.',
  limite_telefone: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.',
  limite_ip: 'Muitos pedidos em pouco tempo. Tente de novo mais tarde ou chame no WhatsApp.',
  dia_bloqueado: 'Esse dia não está disponível. Escolha outro.',
  dados_invalidos: 'Confira os dados e tente de novo.',
  captcha_invalido: 'Não conseguimos confirmar que você não é um robô. Recarregue a página.',
}
const ERRO_REDE = 'Não foi possível enviar agora. Tente de novo.'

// Envio real (Edge Function solicitar-agendamento, com CPF e Turnstile) só quando o build pede explicitamente.
// Sem a variável, o formulário é uma simulação: nada sai do navegador, não pede CPF e não carrega o Turnstile.
const ENVIO_REAL = import.meta.env.VITE_ENVIO_REAL === 'true'

// Os cartões de tratamento e os botões "Agendar" pedem ao formulário para escolher o tratamento e receber o foco
export const EVENTO_TRATAMENTO = 'clara:tratamento'
export function escolherTratamento(nome?: string) {
  window.dispatchEvent(new CustomEvent(EVENTO_TRATAMENTO, { detail: nome }))
}

// Dados inventados para testar a demonstração (domínio example.com reservado; número de teste)
function proximoDiaUtil(): string {
  const d = new Date(`${hojeSP()}T12:00:00Z`)
  for (let i = 0; i < 30; i++) {
    d.setUTCDate(d.getUTCDate() + 1)
    const iso = d.toISOString().slice(0, 10)
    if (!diaBloqueado(iso)) return iso
  }
  return ''
}
const ficticios = () => ({ nome: 'Paciente Fictício', email: 'paciente@example.com', telefone: '(11) 90000-0000', dia: proximoDiaUtil() })

const campo: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, fontWeight: 500 }
const entrada: CSSProperties = { font: 'inherit', padding: 12, border: '1px solid #8A9994', borderRadius: 10, background: '#FFFFFF', minHeight: 46, boxSizing: 'border-box' }
const erroEstilo: CSSProperties = { color: '#A52D35', fontSize: 13, fontWeight: 400 }
const botaoSec: CSSProperties = { font: 'inherit', fontWeight: 600, fontSize: 14, background: '#FFFFFF', color: '#155B54', border: '1px solid #155B54', borderRadius: 10, padding: '10px 16px', minHeight: 44, cursor: 'pointer' }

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

const VAZIO = { tratamento: 'Avaliação', nome: '', cpf: '', email: '', telefone: '', dia: '', periodo: 'manha', site_url: '' }

export function FormAgendamento({ envioReal = ENVIO_REAL }: { envioReal?: boolean }) {
  const chave = useRef(crypto.randomUUID())
  const enviando = useRef(false)
  const selRef = useRef<HTMLSelectElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [v, setV] = useState(VAZIO)
  const [consentiu, setConsentiu] = useState(false)
  const [token, setToken] = useState('')
  const [widget, setWidget] = useState(0)
  const [erros, setErros] = useState<Record<string, string>>({})
  const [travado, setTravado] = useState(false)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [pedirFoco, setPedirFoco] = useState(0)
  const onToken = useCallback((t: string) => setToken(t), [])
  const semConfig = envioReal && configFaltando()

  // cartão "Agendar implante" etc.: escolhe o tratamento, volta do aviso de sucesso e leva o foco ao campo Tratamento
  useEffect(() => {
    const escolher = (e: Event) => {
      const nome = (e as CustomEvent<string | undefined>).detail
      setAviso((a) => (a?.ok ? null : a))
      if (nome && TRATAMENTOS.includes(nome)) setV((s) => ({ ...s, tratamento: nome }))
      setPedirFoco((n) => n + 1)
    }
    window.addEventListener(EVENTO_TRATAMENTO, escolher)
    return () => window.removeEventListener(EVENTO_TRATAMENTO, escolher)
  }, [])
  useEffect(() => {
    if (!pedirFoco) return
    const reduz = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const alvo = document.getElementById('agendar') ?? formRef.current
    alvo?.scrollIntoView?.({ behavior: reduz ? 'auto' : 'smooth', block: 'start' })
    selRef.current?.focus({ preventScroll: true })
  }, [pedirFoco])
  useEffect(() => { if (aviso?.ok) statusRef.current?.focus() }, [aviso])

  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV((s) => ({ ...s, [k]: e.target.value }))
  const bloqueio = v.dia ? diaBloqueado(v.dia) : false
  const erroDia = bloqueio ? ERROS_DIA[bloqueio] : erros.dia

  // token do Turnstile é de uso único: após falha, descarta e remonta o widget para obter um novo
  function falhou(texto: string) {
    setAviso({ ok: false, texto })
    setToken('')
    setWidget((n) => n + 1)
  }

  function validar(telefone: string | null) {
    const novos: Record<string, string> = {}
    if (!v.nome.trim()) novos.nome = 'Informe seu nome'
    if (envioReal && !cpfValido(v.cpf)) novos.cpf = 'CPF inválido'
    if (!emailValido(v.email)) novos.email = 'E-mail inválido'
    if (!telefone) novos.telefone = 'WhatsApp inválido'
    if (!v.dia || bloqueio) novos.dia = v.dia ? ERROS_DIA[bloqueio as keyof typeof ERROS_DIA] : 'Escolha uma data a partir de hoje'
    setErros(novos)
    const primeiro = Object.keys(novos)[0]
    if (primeiro) formRef.current?.querySelector<HTMLElement>(`[name="${primeiro}"]`)?.focus()
    return !primeiro
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (enviando.current || semConfig) return
    const telefone = normalizarTelefone(v.telefone)
    if (!validar(telefone)) return

    if (!envioReal) {
      setAviso({ ok: true, texto: `Pedido simulado: ${v.tratamento.toLowerCase()}, ${formatarData(v.dia)}, ${PERIODOS[v.periodo]}. Nada foi enviado; nesta demonstração o pedido existe só nesta tela.` })
      return
    }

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

  if (aviso?.ok) return (
    <div ref={statusRef} tabIndex={-1} role="status" style={{ flex: '1 1 480px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'flex-start', outlineOffset: 4 }}>
      <p style={{ margin: 0, fontSize: 18, fontWeight: 600, color: '#155B54', lineHeight: 1.5 }}>{aviso.texto}</p>
      {!envioReal && (
        <>
          <Link to="/painel" style={{ fontWeight: 600 }}>Ver como a clínica recebe os pedidos no painel</Link>
          <button type="button" style={botaoSec} onClick={() => { setV(VAZIO); setErros({}); setAviso(null); setPedirFoco((n) => n + 1) }}>Fazer outro pedido</button>
        </>
      )}
    </div>
  )

  const podeEnviar = envioReal ? consentiu && !!token && !travado : true
  const erroDe = (k: string, texto?: string) => texto ? { 'aria-invalid': true as const, 'aria-describedby': `erro-${k}` } : {}

  return (
    <form ref={formRef} onSubmit={enviar} noValidate aria-labelledby="agendar-t" aria-describedby={!envioReal || import.meta.env.VITE_DEMO_ABERTA === 'true' ? 'aviso-form' : undefined} style={{ flex: '1 1 480px', minWidth: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, background: '#F6F7F4', border: '1px solid #D6DEDA', borderRadius: 20, padding: 'clamp(16px, 5vw, 28px)' }}>
      {!envioReal ? (
        <div style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 10, background: '#FFF6E5', border: '1px solid #E5C58A', borderRadius: 12, padding: 14 }}>
          <p id="aviso-form" style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#5C3D00' }}>
            <strong>Demonstração.</strong> Nada do que você digitar sai do seu navegador e não pedimos CPF. Use dados inventados ou preencha com os fictícios.
          </p>
          <button type="button" style={{ ...botaoSec, alignSelf: 'flex-start' }} onClick={() => { setV((s) => ({ ...s, ...ficticios() })); setErros({}) }}>Preencher com dados fictícios</button>
        </div>
      ) : import.meta.env.VITE_DEMO_ABERTA === 'true' ? (
        <p id="aviso-form" style={{ gridColumn: '1 / -1', margin: 0, fontSize: 13, color: '#805500' }}>Demonstração: use dados fictícios. O que for enviado aparece no painel de teste.</p>
      ) : null}
      <label style={{ ...campo, gridColumn: '1 / -1' }}>Tratamento
        <select ref={selRef} name="tratamento" value={v.tratamento} onChange={set('tratamento')} style={entrada}>{TRATAMENTOS.map((t) => <option key={t}>{t}</option>)}</select>
      </label>
      <label style={campo}>Seu nome
        <input type="text" name="nome" value={v.nome} onChange={set('nome')} autoComplete={envioReal ? 'name' : 'off'} style={entrada} {...erroDe('nome', erros.nome)} />
        {erros.nome && <span id="erro-nome" style={erroEstilo}>{erros.nome}</span>}
      </label>
      {envioReal && (
        <label style={campo}>CPF
          <input type="text" name="cpf" inputMode="numeric" placeholder="000.000.000-00" value={v.cpf} onChange={(e) => setV((s) => ({ ...s, cpf: mascaraCpf(e.target.value) }))} style={entrada} {...erroDe('cpf', erros.cpf)} />
          {erros.cpf && <span id="erro-cpf" style={erroEstilo}>{erros.cpf}</span>}
        </label>
      )}
      <label style={campo}>E-mail
        <input type="email" name="email" value={v.email} onChange={set('email')} autoComplete={envioReal ? 'email' : 'off'} style={entrada} {...erroDe('email', erros.email)} />
        {erros.email && <span id="erro-email" style={erroEstilo}>{erros.email}</span>}
      </label>
      <label style={campo}>WhatsApp
        <input type="tel" name="telefone" placeholder="(11) 90000-0000" value={v.telefone} onChange={set('telefone')} autoComplete={envioReal ? 'tel' : 'off'} style={entrada} {...erroDe('telefone', erros.telefone)} />
        {erros.telefone && <span id="erro-telefone" style={erroEstilo}>{erros.telefone}</span>}
      </label>
      <label style={campo}>Dia preferido
        <input type="date" name="dia" value={v.dia} onChange={set('dia')} style={entrada} {...erroDe('dia', erroDia)} />
        {erroDia && <span id="erro-dia" style={erroEstilo}>{erroDia}</span>}
      </label>
      <label style={campo}>Período
        <select name="periodo" value={v.periodo} onChange={set('periodo')} style={entrada}>
          <option value="manha">Manhã</option><option value="tarde">Tarde</option><option value="noite">Noite</option>
        </select>
      </label>
      {envioReal && (
        <>
          <input type="text" name="site_url" value={v.site_url} onChange={set('site_url')} aria-hidden="true" tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: -9999, width: 1, height: 1, opacity: 0 }} />
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, gridColumn: '1 / -1' }}>
            <input type="checkbox" checked={consentiu} onChange={(e) => setConsentiu(e.target.checked)} style={{ marginTop: 3, width: 20, height: 20 }} />
            <span>Concordo com o uso dos meus dados para agendar (ver <Link to="/privacidade">Política de Privacidade</Link>)</span>
          </label>
          <div style={{ gridColumn: '1 / -1' }}><Turnstile key={widget} onToken={onToken} /></div>
        </>
      )}
      {(aviso || semConfig) && <p role="alert" style={{ ...erroEstilo, gridColumn: '1 / -1', margin: 0, fontSize: 14 }}>{aviso?.texto ?? ERRO_REDE}</p>}
      <button type="submit" disabled={!podeEnviar} style={{ gridColumn: '1 / -1', font: 'inherit', fontWeight: 600, fontSize: 16, background: podeEnviar ? '#155B54' : '#7C9A94', color: '#FFFFFF', border: 0, borderRadius: 12, padding: 16, minHeight: 52, cursor: podeEnviar ? 'pointer' : 'not-allowed' }}>
        {travado ? 'Enviando…' : envioReal ? 'Enviar pedido de avaliação' : 'Simular pedido de avaliação'}
      </button>
    </form>
  )
}
