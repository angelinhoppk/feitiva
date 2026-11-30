// FEI-001-R1 local verification: headless Chrome over CDP, site served from the repo root.
// Usage: node tools/novo/test/run.mjs  (expects http://127.0.0.1:8765 serving the repo root)
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const BASE = 'http://127.0.0.1:8765';
const OUT = process.env.SHOTS || 'docs/central/fei-001-r1';
mkdirSync(OUT, { recursive: true });
const WIDTHS = [360, 390, 768, 1024, 1440];
const PAGES = ['/novo/', '/novo/projetos/', '/novo/projetos/consultorio-neuropsicologia/', '/novo/projetos/feitiva-clinic/',
  '/novo/projetos/maison-rose/', '/novo/projetos/na-chapa-burger/', '/novo/projetos/rose-nail-studio/', '/novo/projetos/kori/'];
const EXTERNAL = /maison-rose\.feitiva\.com\.br|images\.unsplash\.com|feitiva-clinic\.vercel\.app|wa\.me|instagram\.com/;

const chrome = spawn('google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=9333', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 2500));
const targets = await (await fetch('http://127.0.0.1:9333/json/list')).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const listeners = [];
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else listeners.forEach(f => f(m));
});
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + JSON.stringify(r.result.exceptionDetails.exception?.description)); return r.result?.result?.value; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let errors = []; let failed = [];
listeners.push(m => {
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
  if (m.method === 'Network.loadingFailed') failed.push(m.params.requestId);
  if (m.method === 'Network.requestWillBeSent') reqUrl[m.params.requestId] = m.params.request.url;
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) badStatus.push(m.params.response.status + ' ' + m.params.response.url);
});
const reqUrl = {}; let badStatus = [];
await send('Runtime.enable'); await send('Network.enable'); await send('Page.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });

const setW = (w, h = 900) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 768 });
const go = async (path) => {
  errors = []; failed = []; badStatus = [];
  await send('Page.navigate', { url: BASE + path });
  await sleep(1400);
};
const results = { overflow: [], console: [], network: [], images: [], links: [], functional: [] };
const log = (k, v) => { results[k].push(v); };

// 1. overflow / console / internal network / internal images, every page × width
for (const w of WIDTHS) {
  await setW(w);
  for (const p of PAGES) {
    await go(p);
    const o = await ev(`(()=>{const W=document.documentElement.clientWidth;return {W,sw:document.documentElement.scrollWidth}})()`);
    if (o.sw > o.W) log('overflow', `${w}px ${p}: scrollWidth ${o.sw} > ${o.W}`);
    const internalFails = failed.map(r => reqUrl[r]).filter(u => u && !EXTERNAL.test(u));
    const internalBad = badStatus.filter(u => !EXTERNAL.test(u));
    if (internalFails.length || internalBad.length) log('network', `${w}px ${p}: ${[...internalFails, ...internalBad].join(', ')}`);
    const realErr = errors.filter(e => !EXTERNAL.test(e) && !/ERR_|net::|Failed to load resource/.test(e));
    if (realErr.length) log('console', `${w}px ${p}: ${realErr.join(' | ')}`);
    const img = await ev(`[...document.images].filter(i=>i.complete&&i.naturalWidth===0&&!/^https?:\\/\\/(?!127)/.test(i.src)).map(i=>i.src)`);
    if (img.length) log('images', `${w}px ${p}: ${img.join(', ')}`);
  }
}

// 2. internal links resolve (status 200)
await setW(1440);
const hrefs = new Set();
for (const p of PAGES) { await go(p); (await ev(`[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))`)).forEach(h => hrefs.add(h)); }
for (const h of hrefs) {
  if (!h.startsWith('/')) continue;
  const path = h.split('#')[0];
  const r = await fetch(BASE + path);
  if (r.status !== 200) log('links', `${h} → ${r.status}`);
}
log('functional', `links internos verificados: ${[...hrefs].filter(h => h.startsWith('/')).length} (externos não verificados: ${[...hrefs].filter(h => !h.startsWith('/')).length})`);

// 3. filters (desktop and mobile)
for (const w of [1440, 390]) {
  await setW(w); await go('/novo/projetos/');
  const f = await ev(`(async()=>{const o={};for(const k of ['sites','sistemas','integradas','todos']){document.querySelector('[data-filter='+k+']').click();await new Promise(r=>setTimeout(r,50));o[k]={vis:document.querySelectorAll('.ix-row:not([hidden])').length,pressed:document.querySelector('[data-filter='+k+']').getAttribute('aria-pressed'),live:document.getElementById('fstatus').textContent,hash:location.hash}}return o})()`);
  log('functional', `${w}px filtros: ${JSON.stringify(f)}`);
  // keyboard: focus moves the preview
  const k = await ev(`(()=>{const a=document.querySelectorAll('.ix-a')[3];a.focus();a.dispatchEvent(new FocusEvent('focusin',{bubbles:true}));const pv=document.querySelector('.ix-cap');return {focused:document.activeElement===a,cap:pv?pv.textContent:null}})()`);
  log('functional', `${w}px foco na linha 4 do índice: ${JSON.stringify(k)}`);
}

// 4. case navigation chain (Próximo projeto) covers every case
await setW(1440);
{ let p = '/novo/projetos/consultorio-neuropsicologia/'; const seen = [];
  for (let i = 0; i < 7; i++) { await go(p); seen.push(p.split('/').slice(-2)[0]); p = await ev(`document.querySelector('a.next').getAttribute('href')`); }
  log('functional', `navegação "Próximo projeto": ${seen.join(' → ')}`); }

// 5. mobile menu: aria, focus trap, Esc, link close (hash and target=_blank)
await setW(390, 844); await go('/novo/');
const menu = await ev(`(async()=>{const b=document.querySelector('.menu-btn'),m=document.getElementById('mmenu');const r={};
 b.click();await new Promise(r=>setTimeout(r,60));r.open={exp:b.getAttribute('aria-expanded'),hidden:m.hidden,focus:document.activeElement.textContent,mainInert:document.querySelector('main').inert,overflow:document.documentElement.style.overflow};
 const last=[...m.querySelectorAll('a')].pop();last.focus();document.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,cancelable:true}));r.tabWrap=document.activeElement.className||document.activeElement.textContent;
 document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));r.esc={exp:b.getAttribute('aria-expanded'),focus:document.activeElement.className,overflow:document.documentElement.style.overflow,mainInert:document.querySelector('main').inert};
 b.click();await new Promise(r=>setTimeout(r,60));const ext=m.querySelector('a[target=_blank]');ext.addEventListener('click',e=>e.preventDefault(),{once:true});ext.click();await new Promise(r=>setTimeout(r,60));r.blankLink={exp:b.getAttribute('aria-expanded'),focus:document.activeElement.className};
 b.click();await new Promise(r=>setTimeout(r,60));const h=[...m.querySelectorAll('a')].find(a=>a.hash==='#contato');h.click();await new Promise(r=>setTimeout(r,120));r.hashLink={exp:b.getAttribute('aria-expanded'),focus:document.activeElement.id};
 return r})()`);
log('functional', `menu mobile: ${JSON.stringify(menu)}`);
await setW(390, 844); await go('/novo/');
const rz = await ev(`(async()=>{document.querySelector('.menu-btn').click();await new Promise(r=>setTimeout(r,60));return true})()`);
await setW(1440); await sleep(300);
log('functional', `menu aberto + tela alargada: ${JSON.stringify(await ev(`({exp:document.querySelector('.menu-btn').getAttribute('aria-expanded'),focus:document.activeElement.textContent,overflow:document.documentElement.style.overflow})`))}`);

// 6. contact form
await setW(1440); await go('/novo/');
const form = await ev(`(async()=>{const f=document.querySelector('[data-contact-form]'),s=f.querySelector('[data-form-status]'),b=f.querySelector('[data-submit]');const r={label:b.textContent};
 b.click();await new Promise(r=>setTimeout(r,40));r.empty={status:s.textContent,errors:[...f.querySelectorAll('.field-error')].filter(e=>e.textContent).length,invalid:f.querySelectorAll('[aria-invalid=true]').length,focus:document.activeElement.id};
 const fill=()=>{f.querySelector('#cf-name').value='Teste Ficticio';f.querySelector('#cf-company').value='Empresa Ficticia';f.querySelector('#cf-email').value='teste@exemplo.com';f.querySelector('#cf-type').value='Ainda não sei';f.querySelector('#cf-message').value='Mensagem de teste com dados ficticios.';};
 fill();f.querySelector('#cf-website').value='spam';const before=location.href;b.click();await new Promise(r=>setTimeout(r,40));r.honeypot={status:s.textContent,stayed:location.href===before,cleared:f.querySelector('#cf-name').value===''};
 return r})()`);
log('functional', `formulário: ${JSON.stringify(form)}`);
// valid submit in mailto mode: intercept the navigation to mailto
await send('Fetch.enable', { patterns: [{ urlPattern: 'mailto:*' }] });
const mail = await ev(`(async()=>{const f=document.querySelector('[data-contact-form]');f.querySelector('#cf-website').value='';f.querySelector('#cf-name').value='Teste Ficticio';f.querySelector('#cf-company').value='Empresa Ficticia';f.querySelector('#cf-email').value='teste@exemplo.com';f.querySelector('#cf-type').value='Ainda não sei';f.querySelector('#cf-message').value='Mensagem de teste com dados ficticios.';
 let href=null;const d=Object.getOwnPropertyDescriptor(Location.prototype,'href');f.querySelector('[data-submit]').click();await new Promise(r=>setTimeout(r,60));return {status:f.querySelector('[data-form-status]').textContent}})()`);
log('functional', `formulário válido (modo e-mail, navegação para mailto interceptada): ${JSON.stringify(mail)}`);
await send('Fetch.disable');

// 7. JS disabled: content visible, form replaced by note, nav reachable on mobile
await send('Emulation.setScriptExecutionDisabled', { value: true });
await setW(390, 844); await go('/novo/');
const nojs = await ev(`({ready:document.documentElement.classList.contains('ready'),formShown:getComputedStyle(document.querySelector('.cform')).display!=='none',noteShown:getComputedStyle(document.querySelector('.cform-nojs')).display!=='none',rvOpacity:getComputedStyle(document.querySelector('[data-rv]')).opacity,navShown:getComputedStyle(document.querySelector('.nav')).display,menuBtn:getComputedStyle(document.querySelector('.menu-btn')).display})`);
log('functional', `sem JavaScript (390px): ${JSON.stringify(nojs)}`);
await send('Emulation.setScriptExecutionDisabled', { value: false });

// 8. reduced motion
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await setW(1440); await go('/novo/');
log('functional', `prefers-reduced-motion: ${JSON.stringify(await ev(`({heroAnim:getComputedStyle(document.querySelector('.hero h1 .l')).animationName,maskAnim:getComputedStyle(document.querySelector('.hero-vis img')).animationName})`))}`);
await send('Emulation.setEmulatedMedia', { features: [] });

// 9. OG meta per page
const og = {};
for (const p of PAGES) { await go(p); og[p] = await ev(`({url:document.querySelector('meta[property="og:url"]')?.content,image:document.querySelector('meta[property="og:image"]')?.content||null,robots:document.querySelector('meta[name=robots]')?.content})`); }
log('functional', `metadados: ${JSON.stringify(og)}`);

// 10. screenshots (evidence)
const shot = async (name, w, h, y) => { await setW(w, h); await go('/novo/' + (name.startsWith('projetos') ? 'projetos/' : '')); await ev(`document.querySelectorAll('[data-rv]').forEach(x=>x.classList.add('on'));document.getAnimations().forEach(a=>a.finish());scrollTo(0,${y});true`); await sleep(500);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 62 }); writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(r.result.data, 'base64')); };
await shot('home-1440-hero', 1440, 900, 0);
await shot('home-1440-contato', 1440, 900, 99999);
await shot('home-390-hero', 390, 844, 0);
await shot('projetos-1440', 1440, 900, 250);
await shot('projetos-390', 390, 844, 300);

console.log(JSON.stringify(results, null, 2));
ws.close(); chrome.kill();
