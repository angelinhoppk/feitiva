import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { EVENTO_ABRIR_COOKIES, lerConsentimento, salvarConsentimento, VERSAO_COOKIES, type Escolhas } from '../lib/consentimento'

const TUDO: Escolhas = { necessarios: true, estatistica: true, marketing: true }
const NADA: Escolhas = { necessarios: true, estatistica: false, marketing: false }

const botao = { padding: '10px 16px', minHeight: 44, borderRadius: 8, border: '1px solid #D6DEDA', background: '#FFFFFF', color: '#1B1C1E', font: 'inherit', cursor: 'pointer' } as const
const botaoPrimario = { ...botao, background: '#155B54', color: '#FFFFFF', borderColor: '#155B54' }

function precisaPerguntar() {
  return lerConsentimento()?.versao !== VERSAO_COOKIES
}

export function BannerCookies() {
  const [aberto, setAberto] = useState(precisaPerguntar)
  const [personalizando, setPersonalizando] = useState(false)
  const [escolhas, setEscolhas] = useState<Escolhas>(() => lerConsentimento()?.escolhas ?? NADA)

  useEffect(() => {
    const abrir = () => {
      setEscolhas(lerConsentimento()?.escolhas ?? NADA)
      setPersonalizando(true)
      setAberto(true)
    }
    window.addEventListener(EVENTO_ABRIR_COOKIES, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_COOKIES, abrir)
  }, [])

  if (!aberto) return null

  const salvar = (e: Escolhas) => {
    salvarConsentimento(e)
    setAberto(false)
    setPersonalizando(false)
  }

  const categorias = [
    { id: 'necessarios', nome: 'Necessários', desc: 'Fazem o site funcionar. Sempre ativos.' },
    { id: 'estatistica', nome: 'Estatística', desc: 'Contam visitas de forma anônima.' },
    { id: 'marketing', nome: 'Marketing', desc: 'Ajudam a medir anúncios.' },
  ] as const

  return (
    <div
      role="dialog"
      aria-label="Cookies"
      style={{ position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 1000, background: '#FFFFFF', borderTop: '1px solid #D6DEDA', color: '#1B1C1E', padding: 16, font: 'inherit' }}
    >
      <p style={{ margin: '0 0 12px' }}>
        Usamos cookies para o site funcionar e, se você permitir, para entender as visitas e melhorar nossos anúncios.{' '}
        <Link to="/cookies" style={{ color: '#155B54' }}>Política de Cookies</Link>
      </p>
      {personalizando && (
        <div style={{ margin: '0 0 12px' }}>
          {categorias.map((c) => (
            <div key={c.id} style={{ marginBottom: 8 }}>
              <label>
                <input
                  type="checkbox"
                  checked={escolhas[c.id]}
                  disabled={c.id === 'necessarios'}
                  onChange={(ev) => setEscolhas({ ...escolhas, [c.id]: ev.target.checked })}
                />{' '}
                {c.nome}
              </label>
              <div style={{ color: '#52605D', fontSize: '0.875em' }}>{c.desc}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" style={botaoPrimario} onClick={() => salvar(TUDO)}>Aceitar todos</button>
        <button type="button" style={botao} onClick={() => salvar(NADA)}>Recusar</button>
        {personalizando ? (
          <button type="button" style={botao} onClick={() => salvar(escolhas)}>Salvar preferências</button>
        ) : (
          <button type="button" style={botao} onClick={() => setPersonalizando(true)}>Personalizar</button>
        )}
      </div>
    </div>
  )
}
