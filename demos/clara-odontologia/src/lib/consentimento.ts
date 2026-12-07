export type Escolhas = { necessarios: true; estatistica: boolean; marketing: boolean }
type Categoria = 'estatistica' | 'marketing'
type Consentimento = { versao: string; escolhas: Escolhas; em: string }

export const VERSAO_COOKIES = '2026-12-06'
const CHAVE = 'clara_consent'
const EVENTO = 'clara:abrir-cookies'
export const EVENTO_ABRIR_COOKIES = EVENTO

let fila: { categoria: Categoria; src: string }[] = []

export function lerConsentimento(): Consentimento | null {
  try {
    const bruto = localStorage.getItem(CHAVE)
    return bruto ? (JSON.parse(bruto) as Consentimento) : null
  } catch {
    return null
  }
}

function descarregarFila() {
  const c = lerConsentimento()
  if (!c || c.versao !== VERSAO_COOKIES) return
  fila = fila.filter(({ categoria, src }) => {
    if (!c.escolhas[categoria]) return true
    const jaExiste = Array.from(document.scripts).some((s) => s.getAttribute('src') === src)
    if (!jaExiste) {
      const s = document.createElement('script')
      s.src = src
      s.async = true
      s.setAttribute('data-categoria', categoria)
      document.head.appendChild(s)
    }
    return false
  })
}

export function salvarConsentimento(escolhas: Escolhas): void {
  try {
    const c: Consentimento = { versao: VERSAO_COOKIES, escolhas, em: new Date().toISOString() }
    localStorage.setItem(CHAVE, JSON.stringify(c))
  } catch {
    return
  }
  descarregarFila()
}

export function registrarScript(categoria: Categoria, src: string): void {
  if (!fila.some((i) => i.src === src && i.categoria === categoria)) fila.push({ categoria, src })
  descarregarFila()
}

export function abrirPreferencias(): void {
  window.dispatchEvent(new CustomEvent(EVENTO))
}
