// Assinatura HMAC-SHA256 aceita por abuse_private.gateway_ip (ts|ip|idempotencyKey). WebCrypto: funciona em Deno e Node.
export async function gatewayHeaders(secret, ip, key, now = Date.now()) {
  if (!secret || secret.length < 32) throw new Error('segredo do gateway ausente');
  const ts = String(Math.floor(now / 1000));
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', material, new TextEncoder().encode(`${ts}|${ip}|${key}`));
  const sig = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { 'x-mr-gw-ts': ts, 'x-mr-gw-ip': ip, 'x-mr-gw-key': key, 'x-mr-gw-sig': sig };
}

// IP do cliente segundo a borda confiável (Cloudflare → cf-connecting-ip; senão primeiro x-forwarded-for).
export function clientIp(headers) {
  const ip = headers.get('cf-connecting-ip') || (headers.get('x-forwarded-for') || '').split(',')[0].trim();
  return /^[0-9a-fA-F:.]{2,64}$/.test(ip) ? ip : null;
}

export async function verifyTurnstile(secret, token, ip, fetchImpl = fetch) {
  if (!token || typeof token !== 'string' || token.length > 2048) return false;
  const body = new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) });
  const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  if (!res.ok) return false;
  const data = await res.json();
  return data.success === true;
}
