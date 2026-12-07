// Deno (Supabase Edge Function). Fora do tsc/vitest; a lógica testada está em handler.ts.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle, sha256Hex } from './handler.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  db: { schema: 'clara' },
})

Deno.serve((req) =>
  handle(req, {
    configurado: env('CLARA_TURNSTILE_SECRET') !== '' && env('CLARA_IP_SALT') !== '',
    async verificarTurnstile(token, ip) {
      const form = new FormData()
      form.append('secret', env('CLARA_TURNSTILE_SECRET'))
      form.append('response', token)
      if (ip) form.append('remoteip', ip)
      const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: form,
      })
      return (await r.json()).success === true
    },
    async chamarRpc(args) {
      const { data, error } = await supabase.rpc('criar_pedido', args)
      if (error) throw error
      return data
    },
    hashIp: (ip) => sha256Hex(ip + env('CLARA_IP_SALT')),
  }),
)
