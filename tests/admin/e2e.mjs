// Teste de ponta a ponta do painel em MODO DEMONSTRAÇÃO (Chrome headless via CDP).
// Uso: python3 -m http.server 8766 (na raiz) & node tests/admin/e2e.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:8766/admin/';
const OUT = process.env.SHOTS || 'docs/fei-002/fei-002-b';
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'maison-admin-'));
const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9334', '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 60; i++) { try { await fetch('http://127.0.0.1:9334/json/version'); break; } catch { await new Promise((r) => setTimeout(r, 250)); } } // Chrome pronto (CI pode ser lento)
const targets = await (await fetch('http://127.0.0.1:9334/json/list')).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); let errors = []; const bad = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400 && m.params.response.url.startsWith('http://127.0.0.1')) bad.push(m.params.response.status + ' ' + m.params.response.url);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = []; let failures = 0;
const ok = (cond, msg) => { results.push(`${cond ? 'ok' : 'FALHOU'} - ${msg}`); if (!cond) failures++; console.log(`${cond ? 'ok' : 'FALHOU'} - ${msg}`); };
const setW = (w, h = 900) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
const shot = async (name, full = true) => {
  const m = await ev('({h: Math.min(document.documentElement.scrollHeight, 4000)})');
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, clip: full ? { x: 0, y: 0, width: await ev('document.documentElement.clientWidth'), height: m.h, scale: 1 } : undefined });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, 'base64'));
};
const idle = async () => { for (let i = 0; i < 40; i++) { if (await ev(`!document.querySelector('[aria-busy=true]')`)) break; await sleep(100); } await sleep(250); };
const click = (sel) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(!e) throw new Error('não achei ${sel.replace(/'/g, '')}'); e.click(); return true})()`);
const text = (sel = 'main') => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
const go = async (hash) => { await ev(`location.hash=${JSON.stringify(hash)}`); await idle(); };
const overflow = () => ev('document.documentElement.scrollWidth > document.documentElement.clientWidth');
const dlgOk = async (fill = {}) => {
  for (const [n, v] of Object.entries(fill)) await ev(`(()=>{const i=document.querySelector('#dlg [name=${n}]'); i.value=${JSON.stringify(v)}; i.dispatchEvent(new Event('input'))})()`);
  await click('#dlg button[value=ok]'); await sleep(400); await idle(); // ação assíncrona + recarga da tela
};

await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
await send('Network.setBlockedURLs', { urls:['*fonts.googleapis.com*', '*fonts.gstatic.com*'] });
await setW(1440);
await send('Page.navigate', { url: BASE });
for (let attempt = 0; attempt < 60; attempt++) {
  if (await ev(`typeof document.querySelector('#login-form')?.onsubmit === 'function'`)) break;
  await sleep(100);
}

// login
ok(await ev(`!document.getElementById('demo-band').hidden`), 'faixa "Modo demonstração" visível');
ok(await ev(`!document.getElementById('login').hidden`), 'abre na tela de entrada');
await shot('01-login-1440', false);
await click('#login-form button'); await idle();
ok(await ev(`!document.getElementById('app').hidden`), 'entra no painel de demonstração');

// visão geral
const dash = await text();
ok(/Pedidos aguardando orçamento\s*2/.test(dash), 'indicador: 2 pedidos aguardando orçamento (derivado dos dados)');
ok(/Entradas realizadas/.test(dash) && /Resultado operacional estimado/.test(dash), 'caixa realizado e resultado estimado têm rótulos distintos');
await shot('02-visao-geral-1440');

// encomendas: orçar e confirmar, capacidade
await go('#/encomendas?s=solicitado');
await shot('03-encomendas-1440');
const firstCode = await ev(`document.querySelector('.order .who .small').innerText.split(' ·')[0]`);
await ev(`document.querySelector('.order').open = true`);
await click('.order [data-act=quote]'); await sleep(200);
await dlgOk({ v: '-5' });
ok(await ev(`!document.querySelector('#dlg .form-error').hidden && document.getElementById('dlg').open`), 'orçamento negativo bloqueado no formulário');
await dlgOk({ v: '145,50' });
ok(/Orçamento registrado/.test(await text('#toast')), 'orçamento registrado com feedback');
await go('#/encomendas?s=orcado');
const card = `[...document.querySelectorAll('.order')].find(o=>o.textContent.includes('${firstCode}'))`;
ok(/R\$\s145,50/.test(await ev(`${card}?.textContent || ''`)), 'encomenda passou a orçada com R$ 145,50');
await go('#/agenda');
await go('#/encomendas?s=orcado');
await ev(`${card}.open = true`);
await ev(`${card}.querySelector('[data-act=confirmado]').click()`); await sleep(200);
ok(/Reserva 2 unidade/.test(await text('#dlg')), 'confirmação explica a reserva de capacidade');
await dlgOk();
ok(/confirmado/.test(await text('#toast')), 'encomenda confirmada');
await go('#/encomendas?s=confirmado');
ok(await ev(`${card}?.textContent.includes('reservada')`), 'capacidade marcada como reservada');
await ev(`${card}.open = true`);
await ev(`${card}.querySelector('[data-act=cancelado]').click()`); await sleep(200);
ok(/volta para a agenda/.test(await text('#dlg')), 'cancelar avisa que a capacidade volta');
await click('#dlg button[value=cancel]'); await idle();
ok(await ev(`!document.getElementById('dlg').open`), 'cancelar o diálogo não faz nada');

// agenda
await go('#/agenda');
await shot('04-agenda-1440');
await ev(`(()=>{const f=[...document.querySelectorAll('form[data-day]')].find(f=>f.querySelector('input').value!=='0'); window.__d=f.dataset.day; f.u.value='abc'; f.querySelector('button').click()})()`); await sleep(300);
ok(/inteiro entre 0 e 200/.test(await text('#toast')), 'capacidade inválida recusada');
await ev(`(()=>{const f=document.querySelector('form[data-day="'+window.__d+'"]'); f.u.value='9'; f.querySelector('button').click()})()`); await idle();
ok(await ev(`document.querySelector('form[data-day="'+window.__d+'"] input').value === '9'`), 'capacidade do dia atualizada para 9');

// calculadora
await go('#/calculadora');
await idle();
const calc = await text();
ok(/Preço sugerido/.test(calc) && /Markup/.test(calc) && /Margem real/.test(calc), 'calculadora mostra preço, margem real e markup separados');
const priceBefore = await ev(`document.querySelector('.product, .price-hero b')?.innerText`);
await ev(`(()=>{const f=document.getElementById('calc-form'); f.margin.value='70'; f.fees.value='30'; f.requestSubmit()})()`); await idle();
ok(/menos de 100%/.test(await text('#calc-form .form-error')), 'taxa 30% + margem 70% recusada');
await ev(`(()=>{const f=document.getElementById('calc-form'); f.margin.value='35'; f.fees.value='5'; f.discount.value='10'; f.requestSubmit()})()`); await idle();
ok(/Com 10,0% de desconto/.test(await text()), 'simulação de desconto exibida');
await shot('05-calculadora-1440');
await click('#save-sim'); await idle(); await sleep(300);
ok(await ev(`document.querySelectorAll('#sim-history [data-pub]').length >= 1`), 'simulação guardada aparece no histórico');
await go('#/catalogo');
const pubPrice = await ev(`document.querySelector('.product .price').innerText`);
await go('#/calculadora');
await click('#sim-history [data-pub]'); await sleep(200);
ok(/Publicar novo preço/.test(await text('#dlg')), 'publicar pede confirmação com preço antigo → novo');
await click('#dlg button[value=cancel]'); await idle();
await go('#/catalogo');
ok(await ev(`document.querySelector('.product .price').innerText`) === pubPrice, 'simular/guardar e cancelar publicação não mudam o catálogo');
await go('#/calculadora');
const simPrice = await ev(`document.querySelector('#sim-history tbody tr td:nth-child(6)').innerText`);
await click('#sim-history [data-pub]'); await sleep(200); await dlgOk();
ok(/Preço publicado/.test(await text('#toast')), 'preço publicado após confirmação');
await go('#/catalogo');
ok(await ev(`document.querySelector('.product .price').innerText`) === simPrice, `catálogo mostra o preço publicado (${simPrice})`);
await shot('06-catalogo-1440');

// fichas: unidade acompanha o ingrediente; nova versão
await go('#/fichas');
const units = await ev(`(()=>{const r=document.querySelector('#rows .row'); const s=r.querySelector('[name=ing]'); const ovo=[...s.options].find(o=>o.text==='Ovos'); s.value=ovo.value; s.dispatchEvent(new Event('change',{bubbles:true})); return [...r.querySelector('[name=unit]').options].map(o=>o.value).join(',')})()`);
ok(units === 'un', 'ingrediente comprado em unidades só oferece "un" na ficha');
const unitsF = await ev(`(()=>{const r=document.querySelector('#rows .row'); const s=r.querySelector('[name=ing]'); const o=[...s.options].find(o=>o.text==='Farinha de amêndoas'); s.value=o.value; s.dispatchEvent(new Event('change',{bubbles:true})); return [...r.querySelector('[name=unit]').options].map(o=>o.value).join(',')})()`);
ok(unitsF === 'g,kg', 'farinha comprada em kg só oferece g/kg (sem ml)');
await ev(`(()=>{const f=document.getElementById('ficha-form'); f.loss.value='100'; f.requestSubmit()})()`); await idle();
ok(/Perda entre 0 e 99/.test(await text('#ficha-form .form-error')), 'perda de 100% recusada');
await ev(`(()=>{const f=document.getElementById('ficha-form'); f.loss.value='6'; f.requestSubmit()})()`); await sleep(400); await idle();
ok(/v2/.test(await text()) && /Nova versão criada/.test(await text('#toast')), 'nova versão v2 da ficha criada');
await shot('07-fichas-1440');

// ingredientes
await go('#/ingredientes');
await click('#new-ing'); await sleep(150);
await dlgOk({ name: 'Pistache', qty: '', cost: '10' });
ok(/maior que zero/.test(await text('#dlg .form-error')), 'ingrediente sem quantidade recusado');
await dlgOk({ name: 'Pistache', qty: '500', unit: 'g', cost: '64,90' });
ok(/Pistache/.test(await text()) && /R\$\s?129,80\/kg/.test(await text()), 'ingrediente criado com custo por kg calculado (R$ 129,80/kg)');
await shot('08-ingredientes-1440');

ok(!(await overflow()), 'sem rolagem horizontal em 1440px');

// responsivo
for (const w of [390, 768]) {
  await setW(w, 844);
  for (const r of ['painel', 'encomendas', 'agenda', 'calculadora', 'fichas', 'ingredientes', 'catalogo']) {
    await go(`#/${r}`);
    const of = await overflow();
    if (of) console.log(await ev(`[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>document.documentElement.clientWidth+1).slice(0,5).map(e=>e.tagName+'.'+e.className+' '+Math.round(e.getBoundingClientRect().right)).join(' | ')`));
    ok(!of, `${w}px ${r}: sem rolagem horizontal`);
    if (w === 390 && ['painel', 'encomendas', 'calculadora'].includes(r)) await shot(`m-${r}-390`);
  }
}
await setW(390, 844); await go('#/painel');
await click('.menu-btn'); await sleep(350);
ok(await ev(`document.getElementById('nav').classList.contains('open') && document.querySelector('.menu-btn').getAttribute('aria-expanded')==='true'`), 'menu móvel abre com aria-expanded');
await shot('m-menu-390', false);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' }); await sleep(300);
ok(await ev(`!document.getElementById('nav').classList.contains('open') && document.activeElement.classList.contains('menu-btn')`), 'Esc fecha o menu e devolve o foco');

// estado de erro e sessão
await setW(1440);
await ev(`location.hash='#/encomendas'`); await idle();
ok(errors.filter((e) => !/fonts\.g/.test(e)).length === 0, `sem erros de console (${errors.length ? errors.join(' | ') : 'nenhum'})`);
ok(bad.length === 0, `sem respostas 4xx/5xx locais (${bad.join(', ') || 'nenhuma'})`);
ok(await ev(`!Object.keys(localStorage).length`), 'nenhum dado de negócio em localStorage');
await click('#logout'); await sleep(300);
ok(await ev(`!document.getElementById('login').hidden`), 'sair volta para a tela de entrada');

writeFileSync(`${OUT}/e2e.txt`, results.join('\n') + '\n');
console.log(failures ? `\n${failures} FALHA(S)` : '\nTODOS OS TESTES DO PAINEL PASSARAM');
chrome.kill(); process.exit(failures ? 1 : 0);
