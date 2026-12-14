export type Deps = {
  configurado: boolean // CLARA_TURNSTILE_SECRET e CLARA_IP_SALT presentes
  verificarTurnstile(token: string, ip: string | null): Promise<boolean>
  chamarRpc(args: Record<string, unknown>): Promise<unknown>
  hashIp(ip: string): Promise<string>
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))
  return Array.from(new Uint8Array(buf), (x) => x.toString(16).padStart(2, '0')).join('')
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })

export async function handle(req: Request, deps: Deps): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: CORS })
  if (!deps.configurado) return json({ ok: false, motivo: 'erro_interno' }, 500)

  let b: Record<string, any>
  try {
    b = await req.json()
    if (!b || typeof b !== 'object') throw 0
  } catch {
    return json({ ok: false, motivo: 'dados_invalidos' }, 400)
  }

  if (b.site_url) return json({ ok: true }) // isca: robô recebe sucesso falso

  const ip =
    // cf-connecting-ip primeiro; no XFF o proxy acrescenta o IP real no FIM (o início é forjável)
    req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for')?.split(',').pop()?.trim() || null
  if (!(await deps.verificarTurnstile(String(b.turnstileToken ?? ''), ip))) {
    return json({ ok: false, motivo: 'captcha_invalido' }, 400)
  }

  return json(
    await deps.chamarRpc({
      p_nome: b.nome,
      p_cpf: b.cpf,
      p_email: b.email,
      p_telefone: b.telefone,
      p_tratamento: b.tratamento,
      p_dia: b.dia,
      p_periodo: b.periodo,
      p_chave: b.chave,
      p_ip_hash: ip ? await deps.hashIp(ip) : null,
      p_consentimento: b.consentimento,
    }),
  )
}
