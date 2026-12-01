// Edge Function (Supabase/Deno) — gateway de pedidos com Cloudflare Turnstile (plano gratuito). NÃO publicada.
// Variáveis: TURNSTILE_SECRET, ORDER_GATEWAY_SECRET (igual a abuse_private.gateway_secret), ALLOWED_ORIGIN.
// SUPABASE_URL e SUPABASE_ANON_KEY são fornecidas pela plataforma. Ver docs/fei-002/FEI-002-R3-OPS.md.
import { gatewayHeaders, clientIp, verifyTurnstile } from './sign.js';

const origin = Deno.env.get('ALLOWED_ORIGIN') ?? '';
const cors = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST' || req.headers.get('origin') !== origin) return reply(403, { message: 'origem não permitida' });
  const raw = await req.text();
  if (raw.length > 10000) return reply(413, { message: 'pedido grande demais' });
  let body: { payload?: Record<string, unknown>; turnstileToken?: string };
  try { body = JSON.parse(raw); } catch { return reply(400, { message: 'pedido inválido' }); }
  const ip = clientIp(req.headers);
  const key = body.payload?.idempotencyKey;
  if (!ip || typeof key !== 'string') return reply(400, { message: 'pedido inválido' });
  if (!(await verifyTurnstile(Deno.env.get('TURNSTILE_SECRET') ?? '', body.turnstileToken ?? '', ip))) {
    return reply(403, { message: 'confirme que você não é um robô e tente de novo' });
  }
  const signed = await gatewayHeaders(Deno.env.get('ORDER_GATEWAY_SECRET') ?? '', ip, key);
  const anon = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const res = await fetch(`${Deno.env.get('SUPABASE_URL')}/rest/v1/rpc/request_order`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json', ...signed },
    body: JSON.stringify({ payload: body.payload }),
  });
  return new Response(await res.text(), { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
});
