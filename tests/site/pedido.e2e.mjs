// Site público × RPC (Chrome headless, API simulada por interceptação CDP). Uso: servidor na raiz :8766 e node tests/site/pedido.e2e.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const BASE = process.env.BASE || 'http://127.0.0.1:8766/';
const profile = mkdtempSync(join(tmpdir(), 'maison-public-'));
const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9335', '--user-data-dir=' + profile, 'about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch('http://127.0.0.1:9335/json/version'); break; } catch { await new Promise((r) => setTimeout(r, 250)); } } // Chrome pronto (CI pode ser lento)
const t = (await (await fetch('http://127.0.0.1:9335/json/list')).json()).find((x) => x.type === 'page');
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); const handlers = []; const logs = []; let fails = 0;
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } else handlers.forEach((h) => h(m)); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.result?.value;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log(`${c ? 'ok' : 'FALHOU'} - ${m}`); if (!c) fails++; };
const b64 = (s) => Buffer.from(s).toString('base64');

let configured = false, mode = 'lose'; const orders = []; const urls = []; const gatewayCalls = [];
const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
handlers.push(async (m) => {
  if (m.method === 'Runtime.consoleAPICalled') logs.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Network.requestWillBeSent') urls.push(m.params.request.url);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request } = m.params;
  const reply = (body, code = 200, type = 'application/json') => send('Fetch.fulfillRequest', { requestId, responseCode: code, responseHeaders: [{ name: 'Content-Type', value: type }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: b64(body) });
  if (request.url.startsWith('https://challenges.cloudflare.com/')) return reply(`let n=0,o;window.turnstile={render:(sel,opt)=>{o=opt;document.querySelector(sel).textContent='verificação falsa';setTimeout(()=>o.callback('token-'+(++n)),10);return 1},reset:()=>setTimeout(()=>o.callback('token-'+(++n)),10)};window.mrTurnstileReady();`, 200, 'text/javascript');
  if (request.url.startsWith('https://gw.exemplo.test/') && request.method === 'POST') { const b = JSON.parse(request.postData); gatewayCalls.push(b); return reply(JSON.stringify({ code: 'MR-GATE01', status: 'solicitado', date: b.payload.date })); }
  if (request.url.endsWith('/site-config.js') && configured === 'gateway') return reply(`export const SITE = { SUPABASE_URL: 'https://api.exemplo.test', SUPABASE_ANON_KEY: 'anon-publica', WHATSAPP: '', ORDER_GATEWAY_URL: 'https://gw.exemplo.test/order', TURNSTILE_SITE_KEY: 'chave-publica-teste' };`, 200, 'text/javascript');
  if (request.url.endsWith('/site-config.js')) return configured ? reply(`export const SITE = { SUPABASE_URL: 'https://api.exemplo.test', SUPABASE_ANON_KEY: 'anon-publica', WHATSAPP: '' };`, 200, 'text/javascript') : send('Fetch.continueRequest', { requestId });
  if (request.method === 'OPTIONS') return reply('', 204);
  if (request.url.includes('public_catalog')) return reply(JSON.stringify([{ slug: 'framboesa-real', name: 'Framboesa da estação', description: 'Descrição do catálogo', image: 'img/framboesa-real-34.webp', priceCents: 9290, options: [{ id: '00000000-0000-4000-8000-000000000123', kind:'tamanho', label:'Grande', extraCents:500 }] }]));
  if (request.url.includes('public_available_dates')) {
    const selection = JSON.parse(request.postData);
    return reply(JSON.stringify(selection.product_slug === 'framboesa-real' && selection.option_ids.length ? [d] : []));
  }
  if (request.url.includes('request_order')) {
    const p = JSON.parse(request.postData).payload; orders.push(p);
    if (mode === 'lose') { mode = 'ok'; return send('Fetch.failRequest', { requestId, errorReason: 'ConnectionReset' }); } // pedido gravado, resposta perdida
    if (mode === 'html502') { mode = 'ok'; return reply('<html>Bad Gateway</html>', 502, 'text/html'); }
    return reply(JSON.stringify({ code: 'MR-TESTE1', status: 'solicitado', date: p.date }));
  }
  send('Fetch.continueRequest', { requestId });
});
await send('Runtime.enable'); await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Network.setBlockedURLs', { urls:['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
await send('Fetch.enable', { patterns: [{ urlPattern: '*site-config.js' }, { urlPattern: 'https://api.exemplo.test/*' }, { urlPattern: 'https://gw.exemplo.test/*' }, { urlPattern: 'https://challenges.cloudflare.com/*' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send('Emulation.setEmulatedMedia', { features:[{ name:'prefers-reduced-motion', value:'reduce' }] });

// 1) sem configuração: nada muda
await send('Page.navigate', { url: BASE }); await sleep(1500);
ok(await ev(`document.querySelector('#form button[type=submit]').textContent`) === 'Enviar pedido pelo WhatsApp', 'sem config: botão continua "Enviar pedido pelo WhatsApp"');
ok(!urls.some((u) => u.includes('api.exemplo.test')) && !(await ev(`!!document.getElementById('tel')`)), 'sem config: nenhuma chamada à API e nenhum campo novo');

// 2) com configuração
configured = true; urls.length = 0;
await send('Page.navigate', { url: BASE }); await sleep(1800);
ok(await ev(`document.querySelector('#form button[type=submit]').textContent`) === 'Enviar pedido', 'com config: botão "Enviar pedido"');
ok(/R\$\s92,90/.test(await ev(`document.querySelector('#prods [data-bolo=framboesa-real]').closest('.row').querySelector('.price').textContent`)), 'preço vem do catálogo publicado (R$ 92,90)');
ok(await ev(`document.querySelector('#prods li').textContent.includes('Framboesa da estação') && document.querySelectorAll('#prods li').length === 1 && document.querySelector('#assinatura').hidden`), 'nome atualizado pelo catálogo e produtos ausentes ocultos');
if (process.env.FEITIVA_SHOTS) {
  mkdirSync(process.env.FEITIVA_SHOTS, { recursive:true });
  await ev("(async()=>{document.querySelector('#cardapio').scrollIntoView({behavior:'instant'}); const img=document.querySelector('#prods img'); img.loading='eager'; await img.decode(); return true})()");
  const image = await send('Page.captureScreenshot', { format:'png' });
  writeFileSync(join(process.env.FEITIVA_SHOTS, 'catalogo-390.png'), Buffer.from(image.result.data, 'base64'));
}
const fill = async (obs) => {
  await ev(`(()=>{const f=document.getElementById('form'); f.bolo.value='framboesa-real'; f.bolo.dispatchEvent(new Event('change')); f.catalogOption.selectedIndex=1; f.catalogOption.dispatchEvent(new Event('change',{bubbles:true})); f.pessoas.selectedIndex=1; f.nome.value='Cliente Fictícia'; f.tel.value='(11) 95555-1234'; f.obs.value='${obs}'; return true})()`);
  for (let i=0; i<40; i++) {
    if (await ev(`document.querySelector('#data option[value="${d}"]') !== null`)) break;
    await sleep(50);
  }
  await ev(`document.getElementById('data').value='${d}'`);
};
const submit = async () => { await ev(`document.getElementById('form').requestSubmit()`); await sleep(700); };
await fill('sem glúten');
await submit();
ok(orders[0]?.items[0].slug === 'framboesa-real' && orders[0]?.items[0].options[0] === '00000000-0000-4000-8000-000000000123', 'pedido usa identificadores publicados de produto e opção');
ok(orders.length === 1 && /não será duplicado/.test(await ev(`document.getElementById('err').textContent`)), 'resposta perdida: aviso para reenviar sem duplicar');
await submit();
ok(orders.length === 2 && orders[1].idempotencyKey === orders[0].idempotencyKey && orders[1].trackingSecret === orders[0].trackingSecret && JSON.stringify(orders[1]) === JSON.stringify(orders[0]), 'reenvio usa a MESMA chave, o MESMO segredo e o mesmo conteúdo');
ok(/^[A-Za-z0-9_-]{32}$/.test(orders[0].trackingSecret) && /^[0-9a-f-]{36}$/.test(orders[0].idempotencyKey), 'segredo de 192 bits (base64url) e chave UUID gerados no navegador');
const okTxt = await ev(`document.getElementById('ok').textContent`);
ok(/MR-TESTE1/.test(okTxt) && okTxt.includes(orders[0].trackingSecret) && /nada foi cobrado/.test(okTxt), 'sucesso mostra código e a chave de acompanhamento, sem prometer pagamento');
await fill('sem glúten'); await submit();
ok(orders[2].idempotencyKey !== orders[0].idempotencyKey && orders[2].trackingSecret !== orders[0].trackingSecret, 'novo pedido após sucesso gera nova chave e novo segredo');
mode = 'html502'; await fill('com flores'); await submit();
ok(/não será duplicado/.test(await ev(`document.getElementById('err').textContent`)), 'erro 502 com HTML: mensagem clara de reenvio');
await ev(`document.getElementById('form').obs.value='com flores e escrita'`); await submit();
ok(orders[4].idempotencyKey !== orders[3].idempotencyKey, 'pedido alterado antes do reenvio usa nova chave (não reaproveita a antiga)');
await ev(`(()=>{const f=document.getElementById('form'); f.bolo.value='Bolo personalizado'; f.pessoas.selectedIndex=1; f.data.value='${d}'; f.nome.value='X'; f.requestSubmit()})()`); await sleep(500);
ok(orders.length === 5 && /o bolo/.test(await ev(`document.getElementById('err').textContent`)), 'formulário conectado exige um produto publicado');
const secrets = orders.map((o) => o.trackingSecret);
ok(!urls.some((u) => secrets.some((s) => u.includes(s))) && !logs.some((l) => secrets.some((s) => l.includes(s))), 'segredo nunca aparece em URL nem no console');
ok(await ev(`!Object.keys(localStorage).length && Object.keys(sessionStorage).every(k=>k==='mr-intro')`), 'pedido não guarda nada em localStorage/sessionStorage (só o flag de abertura que já existia)');
ok(await ev('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), '390px sem rolagem horizontal');
if (fails) console.log(logs.join('\n'), urls.filter(u=>/api|config/.test(u)));
// gateway com CAPTCHA (Turnstile simulado): pedido vai à Edge Function com token de uso único, nunca direto à RPC
configured = 'gateway'; urls.length = 0; const before = orders.length;
await send('Page.navigate', { url: BASE }); await sleep(1800);
ok(await ev(`document.getElementById('captcha')?.textContent === 'verificação falsa'`), 'gateway: verificação anti-robô aparece no formulário');
await fill('com gateway'); await submit();
ok(gatewayCalls.length === 1 && gatewayCalls[0].turnstileToken === 'token-1' && gatewayCalls[0].payload.idempotencyKey && orders.length === before
  && !urls.some((u) => u.includes('rpc/request_order')), 'gateway: pedido enviado à Edge Function com token, sem chamar a RPC diretamente');
ok(/MR-GATE01/.test(await ev(`document.getElementById('ok').textContent`)), 'gateway: código do pedido exibido');
await sleep(100); await fill('segundo'); await submit();
ok(gatewayCalls.length === 2 && gatewayCalls[1].turnstileToken === 'token-2', 'gateway: cada envio usa um token novo (uso único)');
chrome.kill(); console.log(fails ? `${fails} FALHA(S)` : 'TODOS OS TESTES DO SITE PASSARAM'); process.exit(fails ? 1 : 0);
