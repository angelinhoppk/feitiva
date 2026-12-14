// Teste local no Chrome headless (CDP), com o Supabase FALSO (mock-supabase.mjs) e rede externa bloqueada.
// Pré-requisito: build apontando para o mock:
//   VITE_SUPABASE_URL=http://127.0.0.1:54399 VITE_SUPABASE_ANON_KEY=chave-falsa-local VITE_DEMO_ABERTA=true npx vite build --outDir dist-local
// Uso: node tests/local/navegador.mjs   (sobe o mock, testa 320/390/768/1024/1440 e sai com 1 se algo falhar)
import { writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { Navegador, dormir } = require('./cdp.cjs')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const raiz = path.resolve(aqui, '..', '..')
const PORTA = 54399
const BASE = `http://127.0.0.1:${PORTA}`
const LARGURAS = [320, 390, 768, 1024, 1440]
const BLOQUEADAS = ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*', '*://images.unsplash.com/*', '*://challenges.cloudflare.com/*', '*supabase.co*', '*://wa.me/*', '*://feitiva.com.br/*']

const ok = [], falhas = []
const conf = (c, m) => (c ? ok : falhas).push(m)

const mock = spawn(process.execPath, [path.join(aqui, 'mock-supabase.mjs'), String(PORTA), path.join(raiz, 'dist-local')], { stdio: 'ignore' })
await dormir(800)

const nav = await Navegador.lancar()
try {
  for (const w of LARGURAS) {
    const s = await nav.novaAba()
    const externas = [], posts = []
    s.cdp.on?.('evento', () => {})
    await s.send('Page.enable'); await s.send('Runtime.enable'); await s.send('Network.enable')
    await s.send('Network.setBlockedURLs', { urls: BLOQUEADAS })
    await s.send('Emulation.setDeviceMetricsOverride', { width: w, height: 720, deviceScaleFactor: 1, mobile: w < 768 })
    // esconde o aviso de cookies (escolha já feita) para medir o layout sem ele
    await s.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('clara_consent', JSON.stringify({versao:'2026-12-06',escolhas:{necessarios:true,estatistica:false,marketing:false},em:'2026-12-12T00:00:00Z'}))
      ;(function(){const o=window.fetch;window.__req=[];window.fetch=function(u,i){window.__req.push([(i&&i.method)||'GET',String(u)]);return o.apply(this,arguments)}})()` })
    const ev = async (expr) => {
      const r = await s.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    const ir = async (rota, espera = 1200) => { await s.send('Page.navigate', { url: BASE + rota }); await dormir(espera) }
    const tecla = async (key, code, vk) => {
      await s.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, ...(key === 'Enter' ? { text: '\r' } : {}) })
      await s.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk })
    }

    // ---- site público
    await ir('/')
    if (process.env.CLARA_QA && [320,1440].includes(w)) {
      const shot = await s.send('Page.captureScreenshot', {format:'jpeg',quality:80})
      writeFileSync(`../work/site-${w}.jpg`, Buffer.from(shot.data,'base64'))
    }
    let e = await ev(`(()=>{const t=document.body.innerText;const f=document.querySelector('form');const av=f&&f.querySelector('#aviso-form');const tr=f&&f.querySelector('select[name=tratamento]');
      return {sw:document.documentElement.scrollWidth,placeholders:(t.match(/\\[[^\\]]*\\]/g)||[]),wa:document.querySelectorAll('a[href*="wa.me"]').length,
        cro:/CRO|Convênio|depoimento|Antes e depois/i.test(t),cpf:!!(f&&f.querySelector('[name=cpf]')),avisoAntes:!!(av&&tr&&(av.compareDocumentPosition(tr)&4)),
        painel:[...document.querySelectorAll('a[href="/painel"]')].length,faixa:/Clínica fictícia criada pela Feitiva/.test(t),cartoes:document.querySelectorAll('#tratamentos li').length,titulo:document.title}})()`)
    conf(e.sw <= w, `${w} site: sem rolagem horizontal (${e.sw})`)
    conf(!e.placeholders.length && !e.wa && !e.cro, `${w} site: sem placeholders, WhatsApp fictício, CRO, convênios ou depoimentos (${e.placeholders.join(' ')})`)
    conf(!e.cpf && e.avisoAntes && e.faixa && e.painel >= 2 && e.cartoes === 5, `${w} site: sem CPF, aviso antes dos campos, faixa de demonstração, ${e.painel} links para o painel, ${e.cartoes} cartões`)
    // os cinco cartões: Enter no link escolhe o tratamento e leva o foco ao campo
    const nomes = await ev(`[...document.querySelectorAll('#tratamentos a[data-tratamento]')].map(a=>a.dataset.tratamento)`)
    let certos = 0
    for (const n of nomes) {
      await ev(`document.querySelector('#tratamentos a[data-tratamento="${n}"]').focus()`)
      await tecla('Enter', 'Enter', 13); await dormir(500)
      const r = await ev(`(()=>{const a=document.activeElement;return {nome:a&&a.name,valor:a&&a.value}})()`)
      if (r.nome === 'tratamento' && r.valor === n) certos++
      else falhas.push(`${w} site: Agendar ${n} → foco em ${r.nome}, valor ${r.valor}`)
    }
    conf(certos === 5, `${w} site: os 5 cartões escolhem o tratamento e levam o foco ao campo (${certos}/5)`)
    // simulação com dados fictícios: nada vai para a rede
    await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Preencher com dados fictícios').click()`); await dormir(200)
    await ev(`document.querySelector('form button[type=submit]').click()`); await dormir(400)
    e = await ev(`(()=>{const st=document.querySelector('[role=status]');return {txt:st&&st.textContent,foco:document.activeElement===st,req:window.__req.filter(([m])=>m!=='GET').length}})()`)
    conf(/Pedido simulado/.test(e.txt || '') && e.foco && e.req === 0, `${w} site: pedido simulado com foco no aviso e nenhum envio (${e.req} requisições de escrita)`)

    // ---- painel: cinco telas
    const telas = [['/painel', 'Início'], ['/painel/agenda', 'Agenda'], ['/painel/pacientes', 'Pacientes'], ['/painel/financeiro', 'Financeiro'], ['/painel/relatorios', 'Relatórios']]
    const titulos = new Set()
    for (const [rota, nome] of telas) {
      await ir(rota)
      e = await ev(`(()=>{const a=document.querySelector('.cl-aside').getBoundingClientRect();const m=document.querySelector('main');const h=m.querySelector('h1');
        return {sw:document.documentElement.scrollWidth,titulo:document.title,h1:h&&h.textContent,barra:Math.round(a.height),h1Top:h?Math.round(h.getBoundingClientRect().top):-1,
          aviso:/Demonstração · dados fictícios/.test(document.body.innerText),site:!!document.querySelector('a[href="/"]')}})()`)
      titulos.add(e.titulo)
      conf(e.sw <= w && e.h1 && e.aviso, `${w} painel ${nome}: sem rolagem horizontal (${e.sw}), h1 "${e.h1}", aviso fictício visível`)
      if (w < 768) conf(e.barra <= 90 && e.h1Top <= 140, `${w} painel ${nome}: barra compacta ${e.barra}px, conteúdo começa em ${e.h1Top}px`)
    }
    conf(titulos.size === 5, `${w} painel: 5 títulos de aba diferentes`)
    // menu compacto por teclado: Enter abre, Escape fecha e devolve o foco
    if (w < 768) {
      await ir('/painel/agenda')
      await ev(`document.querySelector('.cl-menu-btn').focus()`)
      await tecla('Enter', 'Enter', 13); await dormir(200)
      let m = await ev(`(()=>{const b=document.querySelector('.cl-menu-btn');const l=document.querySelector('.cl-nav a');return {exp:b.getAttribute('aria-expanded'),vis:l.getBoundingClientRect().height>0,site:!!document.querySelector('.cl-menu a[href="/"]').offsetParent}})()`)
      await tecla('Tab', 'Tab', 9); await dormir(100)
      const dentro = await ev(`!!document.activeElement.closest('#cl-menu')`)
      await tecla('Escape', 'Escape', 27); await dormir(200)
      const depois = await ev(`(()=>{const b=document.querySelector('.cl-menu-btn');return {exp:b.getAttribute('aria-expanded'),foco:document.activeElement===b,vis:document.querySelector('.cl-nav a').getBoundingClientRect().height>0}})()`)
      conf(m.exp === 'true' && m.vis && m.site && dentro && depois.exp === 'false' && depois.foco && !depois.vis, `${w} painel: menu abre com Enter, Tab entra nos links, Escape fecha e devolve o foco`)
    }

    // ---- Início: links "Abrir ficha" com nome e horário diferentes
    await ir('/painel')
    if (process.env.CLARA_QA && [320,1440].includes(w)) {
      const shot = await s.send('Page.captureScreenshot', {format:'jpeg',quality:80})
      writeFileSync(`../work/painel-${w}.jpg`, Buffer.from(shot.data,'base64'))
    }
    e = await ev(`[...document.querySelectorAll('a')].filter(a=>a.textContent==='Abrir ficha').map(a=>a.getAttribute('aria-label'))`)
    conf(e.length >= 3 && new Set(e).size === e.length && e.every(l => /^Abrir ficha de .+, consulta das \d\d:\d\d$/.test(l)), `${w} início: ${e.length} links "Abrir ficha" com nomes distintos (${e[0]})`)

    // ---- Relatórios: período nos cartões do mês
    await ir('/painel/relatorios')
    e = await ev(`[...document.querySelectorAll('main section span')].filter(x=>/^Mês: /.test(x.textContent)).length`)
    conf(e === 2, `${w} relatórios: 2 cartões dizem o mês`)

    // ---- Ficha: abas por teclado, cada painel com conteúdo e sem estouro
    await ir('/painel/pacientes/pa1', 1500)
    await ev(`document.querySelector('[role=tab][aria-selected=true]').focus()`)
    const vistos = []
    for (let i = 0; i < 5; i++) {
      const r = await ev(`(()=>{const t=document.activeElement;const p=document.getElementById('aba-painel');return {aba:t.textContent,sel:t.getAttribute('aria-selected'),liga:p.getAttribute('aria-labelledby')===t.id,txt:p.innerText.length,sw:document.documentElement.scrollWidth}})()`)
      vistos.push(r)
      await tecla('ArrowRight', 'ArrowRight', 39); await dormir(200)
    }
    conf(new Set(vistos.map(v => v.aba)).size === 5 && vistos.every(v => v.sel === 'true' && v.liga && v.txt > 0 && v.sw <= w), `${w} ficha: 5 abas por seta, painel ligado e sem estouro (${vistos.map(v => v.aba).join(', ')})`)

    // ---- Agenda: confirmar um pedido com o mock (nenhum dado real)
    if (w === 390 || w === 1440) {
      const dia = await ev(`fetch('${BASE}/rest/v1/pedidos?status=eq.aberto&order=dia.asc').then(r=>r.json()).then(l=>l[0].dia)`)
      await ir('/painel/agenda?dia=' + dia, 1500)
      await ev(`(async()=>{const b=[...document.querySelectorAll('button')].find(b=>/^${dia.slice(8).replace(/^0/, '')} de /.test(b.getAttribute('aria-label')||''));b&&b.click();await new Promise(r=>setTimeout(r,300));
        const c=[...document.querySelectorAll('button')].find(b=>/^Confirmar horário do pedido de/.test(b.getAttribute('aria-label')||''));c.click();await new Promise(r=>setTimeout(r,300))})()`)
      await ev(`(async()=>{const h=document.querySelector('aside input[type=time]');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(h,'10:00');h.dispatchEvent(new Event('input',{bubbles:true}));
        await new Promise(r=>setTimeout(r,200));[...document.querySelectorAll('button')].find(b=>b.textContent==='Confirmar na demonstração').click();await new Promise(r=>setTimeout(r,900))})()`)
      e = await ev(`(async()=>({ok:/Consulta confirmada/.test(document.body.innerText),escritas:await fetch('${BASE}/__escritas').then(r=>r.json())}))()`)
      conf(e.ok && e.escritas.some(x => x.rpc === 'confirmar_pedido'), `${w} agenda: confirmar pedido no mock (rpc confirmar_pedido) e aviso de consulta confirmada`)
    }
    await s.fechar()
  }
} finally {
  await nav.fechar()
  mock.kill()
}
ok.forEach((m) => console.log('ok    ' + m))
falhas.forEach((m) => console.log('FALHA ' + m))
console.log(`\n${ok.length} ok, ${falhas.length} falha(s)`)
process.exit(falhas.length ? 1 : 0)
