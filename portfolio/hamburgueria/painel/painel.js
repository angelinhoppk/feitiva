(() => {
const $ = s => document.querySelector(s), M = (n, d = 0) => { const el = document.createElement('div'); return el; };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let view = 'pedidos', orders = [], products = [], zones = [], store = null, seen = null, sound = false, editing = false;
const TITLES = { pedidos: ['Pedidos de hoje', 'Faça um pedido de teste no site e ele aparece aqui na hora (atualiza a cada 3 segundos).'], cardapio: ['Cardápio e preços', 'Mude o preço ou marque como esgotado. O site da loja muda na hora.'], loja: ['Horário e taxas', 'Abra ou feche a loja, ajuste o horário e a taxa de cada bairro.'], relatorio: ['Relatório do dia', 'Faturamento, pedidos e o que mais saiu hoje. Pedidos cancelados não entram.'] };
const ago = d => { const m = Math.max(0, Math.round((Date.now() - new Date(d)) / 60000)); return m < 1 ? 'agora' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h`; };
const mins = d => Math.round((Date.now() - new Date(d)) / 60000);
const hhmm = d => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const PAY = { pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' };
function beep() { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.setValueAtTime(.2, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + .5); o.start(); o.stop(c.currentTime + .5); } catch (e) {} }

if (sessionStorage.getItem('nc_demo')) start(); else { $('#gate').hidden = false; $('#enter').onclick = () => { sessionStorage.setItem('nc_demo', '1'); $('#gate').hidden = true; start(); }; }
function start() {
  $('#app').hidden = false;
  document.querySelectorAll('.tabsn button').forEach(b => b.onclick = () => { view = b.dataset.v; document.querySelectorAll('.tabsn button').forEach(x => x.setAttribute('aria-selected', x === b)); $('#v-title').textContent = TITLES[view][0]; $('#v-help').textContent = TITLES[view][1]; draw(); $('#view').focus(); });
  $('#snd').onclick = () => { sound = !sound; $('#snd').setAttribute('aria-pressed', sound); $('#snd').textContent = 'Som de pedido novo: ' + (sound ? 'ligado' : 'desligado'); if (sound) beep(); };
  $('#loja').onclick = async () => { await run(() => ncApi.rpc('nc_set_store', { p_open: !store.is_open, p_opens: store.opens, p_closes: store.closes, p_prep: store.prep_min })); };
  ncApi.rpc('nc_touch').catch(() => {}).then(refresh); setInterval(refresh, 3000); setInterval(() => ncApi.rpc('nc_touch').catch(() => {}), 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}
async function run(fn) { try { await fn(); await refresh(true); } catch (e) { alert('Não consegui salvar: ' + (e.message || 'tente de novo')); } }
async function refresh(force) {
  if (editing && !force) return;
  try {
    [orders, products, zones, store] = await Promise.all([ncApi.get('nc_orders?select=*&order=num.desc'), ncApi.get('nc_products?select=*&order=sort'), ncApi.get('nc_zones?select=*&order=sort'), ncApi.get('nc_store?select=*&id=eq.1').then(r => r[0])]);
  } catch (e) { $('#v-help').textContent = 'Sem conexão. Tentando de novo…'; return; }
  const ids = new Set(orders.map(o => o.num)); const fresh = seen ? [...ids].filter(n => !seen.has(n)) : []; if (fresh.length && sound) beep(); seen = ids;
  window.__fresh = new Set(fresh.concat([...(window.__fresh || [])].filter(n => orders.find(o => o.num === n && mins(o.created_at) < 1)))) ;
  $('#loja').setAttribute('aria-pressed', store.is_open); $('#loja-t').textContent = store.is_open ? 'Loja aberta · recebendo pedidos' : 'Loja fechada · não recebe pedidos';
  $('#v-help').textContent !== TITLES[view][1] && ($('#v-help').textContent = TITLES[view][1]);
  if (!document.activeElement || !document.activeElement.closest('#view input,#view textarea')) draw();
}
const n3 = n => String(n).padStart(3, '0');
function ordCard(o) {
  const act = { novo: ['Começar preparo', 'chapa'], chapa: [o.mode === 'entrega' ? 'Saiu para entrega' : 'Pronto para retirar', 'saiu'], saiu: [o.mode === 'entrega' ? 'Marcar como entregue' : 'Cliente retirou', 'entregue'] }[o.status];
  const late = o.status === 'chapa' && mins(o.status_at) >= 15;
  const wa = `https://wa.me/55${''}?text=`;
  const items = o.items.map(i => `<li>${i.qty}× ${esc(i.name)}</li>`).join('');
  const where = o.mode === 'entrega' ? `Entrega · ${esc(o.address)} · ${esc(o.zone)}` : 'Retirada no balcão';
  const pay = `${PAY[o.payment]}${o.change_for ? ' · troco para R$ ' + o.change_for : ''}`;
  return `<article class="ord${window.__fresh?.has(o.num) ? ' new' : ''}"><h3><span>#${n3(o.num)} ${esc(o.name)}</span><span class="tag2">${o.mode === 'entrega' ? 'ENTREGA' : 'RETIRADA'}</span></h3>
  <p class="meta ${late ? 'late' : ''}">${late ? 'ATRASADO ' : ''}${ago(o.status_at)} · ${hhmm(o.created_at)}</p><ul>${items}</ul>${o.notes ? `<p class="obs"><strong>Obs:</strong> ${esc(o.notes)}</p>` : ''}
  <p class="info">${where}<br>${pay} · <strong>R$ ${o.total}</strong></p>
  <div class="btns">${act ? `<button class="b go" data-s="${o.num}|${act[1]}">${act[0]}</button>` : ''}<button class="b" data-print="${o.num}">Imprimir</button>${o.status !== 'cancelado' && o.status !== 'entregue' ? `<button class="b link" data-s="${o.num}|cancelado">Cancelar</button>` : ''}</div></article>`;
}
function draw() {
  const v = $('#view');
  if (view === 'pedidos') {
    const ok = orders.filter(o => o.status !== 'cancelado'), canc = orders.filter(o => o.status === 'cancelado'), fat = ok.reduce((a, o) => a + o.total, 0);
    const cnt = {}; ok.forEach(o => o.items.forEach(i => cnt[i.name] = (cnt[i.name] || 0) + i.qty)); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
    const col = (k, title, cls = '') => { const l = orders.filter(o => o.status === k); return `<section class="col ${cls}" aria-label="${title}"><h2>${title}<span>${l.length}</span></h2>${l.length ? (k === 'entregue' ? l.slice(0, 3).map(o => `<div class="done"><span>#${n3(o.num)} ${esc(o.name)} · ${hhmm(o.status_at)}</span><span>R$ ${o.total}</span></div>`).join('') + (l.length > 3 ? `<p><button class="b" data-more>Ver os outros ${l.length - 3}</button></p>` : '') : l.map(ordCard).join('')) : '<p style="font-size:14px">Nenhum pedido aqui.</p>'}</section>`; };
    v.innerHTML = `<p class="kpi"><span><strong>R$ ${fat.toLocaleString('pt-BR')}</strong> em ${ok.length} pedidos</span><span>Ticket médio <strong>R$ ${ok.length ? (fat / ok.length).toFixed(2).replace('.', ',') : '0'}</strong></span><span>Mais vendido <strong>${top ? esc(top[0]) + ' (' + top[1] + ')' : '—'}</strong></span><span>${canc.length} cancelado${canc.length === 1 ? '' : 's'}</span></p>
    <div class="cols">${col('novo', 'Novos', 'n')}${col('chapa', 'Na chapa')}${col('saiu', 'Saiu ou pronto')}${col('entregue', 'Entregues')}</div>
    ${canc.length ? `<p style="font-size:14px">Cancelados hoje: ${canc.map(o => '#' + n3(o.num) + ' ' + esc(o.name)).join(', ')}</p>` : ''}`;
  } else if (view === 'cardapio') {
    v.innerHTML = `<div class="card2"><table><thead><tr><th>Item</th><th>Preço (R$)</th><th>Disponível</th></tr></thead><tbody>${products.map(p => `<tr><td>${esc(p.name)}${p.available ? '' : ' <span class="sold">esgotado</span>'}</td><td><input type="number" min="1" max="999" value="${p.price}" aria-label="Preço de ${esc(p.name)}" data-pp="${p.id}"></td><td><button class="b" data-av="${p.id}" aria-pressed="${p.available}">${p.available ? 'Marcar como esgotado' : 'Voltou ao cardápio'}</button></td></tr>`).join('')}</tbody></table></div>`;
  } else if (view === 'loja') {
    v.innerHTML = `<div class="card2"><h2 class="name" style="font-size:30px">Horário</h2><div style="display:flex;gap:14px;flex-wrap:wrap;align-items:end;margin-top:10px"><label class="fld">Abre às<input id="h-o" value="${esc(store.opens)}" maxlength="8"></label><label class="fld">Fecha às<input id="h-c" value="${esc(store.closes)}" maxlength="8"></label><label class="fld">Preparo (min)<input id="h-p" type="number" min="10" max="120" value="${store.prep_min}"></label><button class="b go" id="h-s">Salvar horário</button></div></div>
    <div class="card2"><h2 class="name" style="font-size:30px">Taxa por bairro</h2><table><tbody>${zones.map(z => `<tr><td>${esc(z.name)}</td><td><input type="number" min="0" max="99" value="${z.fee}" aria-label="Taxa de ${esc(z.name)}" data-zf="${esc(z.name)}"></td></tr>`).join('')}</tbody></table><p style="font-size:13px">A taxa nova vale para os próximos pedidos.</p></div>`;
  } else {
    const ok = orders.filter(o => o.status !== 'cancelado'), fat = ok.reduce((a, o) => a + o.total, 0), cnt = {};
    ok.forEach(o => o.items.forEach(i => cnt[i.name] = (cnt[i.name] || 0) + i.qty)); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 6), max = top[0]?.[1] || 1;
    const pay = {}; ok.forEach(o => pay[o.payment] = (pay[o.payment] || 0) + o.total);
    v.innerHTML = `<div class="grid3"><div class="card2"><p>Faturamento</p><p class="big">R$ ${fat.toLocaleString('pt-BR')}</p></div><div class="card2"><p>Pedidos</p><p class="big">${ok.length}</p></div><div class="card2"><p>Ticket médio</p><p class="big">R$ ${ok.length ? (fat / ok.length).toFixed(2).replace('.', ',') : '0'}</p></div></div>
    <div class="card2"><h2 class="name" style="font-size:30px">Mais vendidos</h2><table><tbody>${top.map(([n, q]) => `<tr><td style="width:40%">${esc(n)}</td><td><div class="bar2" style="width:${q / max * 100}%"></div></td><td>${q}</td></tr>`).join('')}</tbody></table></div>
    <div class="card2"><h2 class="name" style="font-size:30px">Por forma de pagamento</h2><table><tbody>${Object.entries(pay).map(([k, t]) => `<tr><td>${PAY[k]}</td><td>R$ ${t}</td></tr>`).join('')}</tbody></table></div>
    <div class="card2"><h2 class="name" style="font-size:30px">Entrega x retirada</h2><p>${ok.filter(o => o.mode === 'entrega').length} entregas · ${ok.filter(o => o.mode === 'retirada').length} retiradas</p></div>`;
  }
}
const vw = $('#view');
vw.addEventListener('click', e => {
  const s = e.target.closest('[data-s]'); if (s) { const [n, st] = s.dataset.s.split('|'); if (st === 'cancelado' && !confirm(`Cancelar o pedido #${n3(n)}?`)) return; return run(() => ncApi.rpc('nc_set_status', { p_num: +n, p_status: st })); }
  const av = e.target.closest('[data-av]'); if (av) { const p = products.find(x => x.id === av.dataset.av); return run(() => ncApi.rpc('nc_set_product', { p_id: p.id, p_price: p.price, p_available: !p.available })); }
  const pr = e.target.closest('[data-print]'); if (pr) { const o = orders.find(x => x.num == pr.dataset.print); let d = $('#print'); if (!d) { d = document.createElement('div'); d.id = 'print'; document.body.append(d); } d.innerHTML = `<pre>NA CHAPA BURGER (demo)\nPedido #${n3(o.num)} · ${hhmm(o.created_at)}\n${o.name}\n${o.items.map(i => i.qty + 'x ' + i.name).join('\n')}\n${o.notes ? 'OBS: ' + o.notes + '\n' : ''}${o.mode === 'entrega' ? o.address + ' - ' + o.zone : 'RETIRADA'}\n${PAY[o.payment]}${o.change_for ? ' troco p/ ' + o.change_for : ''}\nTOTAL R$ ${o.total}</pre>`; return window.print(); }
  if (e.target.closest('[data-more]')) { const l = orders.filter(o => o.status === 'entregue'); e.target.closest('.col').innerHTML = `<h2>Entregues<span>${l.length}</span></h2>` + l.map(o => `<div class="done"><span>#${n3(o.num)} ${esc(o.name)} · ${hhmm(o.status_at)}</span><span>R$ ${o.total}</span></div>`).join(''); return; }
  if (e.target.id === 'h-s') return run(() => ncApi.rpc('nc_set_store', { p_open: store.is_open, p_opens: $('#h-o').value.trim(), p_closes: $('#h-c').value.trim(), p_prep: +$('#h-p').value }));
});
vw.addEventListener('focusin', e => { if (e.target.matches('input')) editing = true; });
vw.addEventListener('focusout', () => { editing = false; });
vw.addEventListener('change', e => {
  const pp = e.target.dataset.pp, zf = e.target.dataset.zf;
  if (pp) { const p = products.find(x => x.id === pp); run(() => ncApi.rpc('nc_set_product', { p_id: pp, p_price: +e.target.value, p_available: p.available })); }
  if (zf) run(() => ncApi.rpc('nc_set_zone', { p_name: zf, p_fee: +e.target.value }));
});
})();
