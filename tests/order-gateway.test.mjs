// Edge Function order-gateway: assinatura compatível com abuse_private.gateway_ip, IP da borda e Turnstile (fetch simulado).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { gatewayHeaders, clientIp, verifyTurnstile } from '../supabase/functions/order-gateway/sign.js';

const secret = 'segredo-de-teste-do-gateway-0123456789';
test('assinatura = HMAC-SHA256(ts|ip|chave) em hex, igual à verificação SQL', async () => {
  const h = await gatewayHeaders(secret, '198.51.100.7', 'chave-1', 1767225600000);
  assert.equal(h['x-mr-gw-ts'], '1767225600');
  assert.equal(h['x-mr-gw-sig'], createHmac('sha256', secret).update('1767225600|198.51.100.7|chave-1').digest('hex'));
  await assert.rejects(gatewayHeaders('curto', '1.1.1.1', 'k'), /segredo/);
});
test('IP do cliente: cf-connecting-ip, senão primeiro x-forwarded-for; lixo é recusado', () => {
  assert.equal(clientIp(new Headers({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.1.1.1' })), '203.0.113.9');
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '2001:db8::1, 10.0.0.1' })), '2001:db8::1');
  assert.equal(clientIp(new Headers({ 'x-forwarded-for': '<script>' })), null);
});
test('Turnstile: só success=true libera; token ausente nem consulta', async () => {
  let calls = 0;
  const fake = (ok) => async (url, opt) => { calls++; assert.match(url, /siteverify$/); assert.match(String(opt.body), /secret=s&response=tok/); return new Response(JSON.stringify({ success: ok })); };
  assert.equal(await verifyTurnstile('s', 'tok', '1.1.1.1', fake(true)), true);
  assert.equal(await verifyTurnstile('s', 'tok', '1.1.1.1', fake(false)), false);
  assert.equal(await verifyTurnstile('s', '', '1.1.1.1', fake(true)), false);
  assert.equal(calls, 2);
});
