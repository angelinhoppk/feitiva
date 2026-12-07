import { useEffect, useRef } from 'react'

declare global {
  interface Window {
    turnstile?: { render(el: HTMLElement, o: Record<string, unknown>): string; remove(id: string): void }
  }
}

const SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const CHAVE_TESTE = '1x00000000000000000000AA'

function carregar(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  return new Promise((ok, erro) => {
    let s = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`)
    if (!s) {
      s = document.createElement('script')
      s.src = SRC
      s.async = true
      document.head.appendChild(s)
    }
    s.addEventListener('load', () => ok())
    s.addEventListener('error', () => erro(new Error('turnstile')))
  })
}

export function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // chave de teste só fora de produção; em produção sem chave o formulário mostra o erro
    const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY || (import.meta.env.PROD ? '' : CHAVE_TESTE)
    if (!sitekey) return
    let id: string | undefined
    let vivo = true
    carregar()
      .then(() => {
        if (!vivo || !ref.current || !window.turnstile) return
        id = window.turnstile.render(ref.current, {
          sitekey,
          callback: onToken,
          'expired-callback': () => onToken(''),
        })
      })
      .catch(() => onToken(''))
    return () => {
      vivo = false
      if (id) window.turnstile?.remove(id)
    }
  }, [onToken])
  return <div ref={ref} />
}
