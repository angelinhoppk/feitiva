(() => {
const $ = s => document.querySelector(s);
const IMG = { duplo: 'img/duplo.webp', batata: 'img/batata.webp' };
const CATS = [['burger','Burgers'],['combo','Combos'],['acomp','Batatas'],['bebida','Bebidas']];
let products = [], zones = [], store = null, cat = 'burger';
const cart = new Map(); // id -> qty
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const find = id => products.find(p => p.id === id);
const count = () => [...cart.values()].reduce((a, b) => a + b, 0);
const sub = () => [...cart].reduce((a, [id, q]) => a + q * (find(id)?.price || 0), 0);
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 2600); }

async function load() {
  try {
    await ncApi.rpc('nc_touch');
    [products, zones, store] = await Promise.all([
      ncApi.get('nc_products?select=*&order=sort'), ncApi.get('nc_zones?select=*&order=sort'),
      ncApi.get('nc_store?select=*&id=eq.1').then(r => r[0])]);
    for (const id of [...cart.keys()]) { const p = find(id); if (!p || !p.available) cart.delete(id); }
    render();
  } catch (e) {
    $('#menu').innerHTML = '<p>Não consegui carregar o cardápio. Confira a internet. <button class="tab" id="retry" type="button">Tentar de novo</button></p>';
    $('#retry').onclick = load;
  }
}
function render() {
  const open = store.is_open;
  const st = `<span class="dot${open ? '' : ' off'}"></span><strong>${open ? 'Aberto agora · até ' + esc(store.closes) : 'Fechado agora'}</strong>${open ? '' : ' · voltamos às ' + esc(store.opens)}`;
  $('#status-m').innerHTML = st; $('#status-d').innerHTML = st;
  const zs = zones.map(z => z.name).join(', ').replace(/, ([^,]*)$/, ' e $1');
  $('#zones-m').textContent = `Entregamos em ${zs}. Retirada no balcão sem taxa.`;
  $('#zones-d').textContent = `Entrega em ${zs} · Retirada sem taxa`;
  $('#foot-hours').textContent = `Av. Brasil, 1500 · terça a domingo, ${store.opens} às ${store.closes} · segunda fechado`;
  const c = find('classico'); if (c) { $('#p-classico').textContent = c.price; const b = document.querySelector('[data-add=classico]'); b.disabled = !c.available || !open; b.textContent = c.available ? '+ ADICIONAR AO PEDIDO' : 'ESGOTADO'; }
  $('#tabs').innerHTML = CATS.map(([k, n]) => `<button class="tab" role="tab" aria-selected="${k === cat}" data-cat="${k}" type="button">${n}</button>`).join('');
  const list = products.filter(p => p.cat === cat);
  const feat = cat === 'burger' ? ['duplo', 'batata'].map(find).filter(Boolean) : [];
  const rest = list.filter(p => !feat.includes(p));
  const card = (p, pink) => `<article class="card${pink ? ' pink' : ''}">${pink ? '' : '<span class="stamp">MAIS PEDIDO</span>'}<img src="${IMG[p.id]}" alt="" loading="lazy" width="400" height="400" style="${pink ? 'transform:rotate(-1deg)' : ''}"><h3 class="name">${esc(p.name)}</h3><div class="foot"><p class="price">${p.price}</p><button class="add" type="button" data-add="${p.id}" aria-label="Adicionar ${esc(p.name)} por ${brl(p.price)}">+</button></div></article>`;
  const row = p => `<article class="item${p.available ? '' : ' off'}"><div><h3 class="name">${esc(p.name)}${p.available ? '' : '<span class="stamp">ESGOTADO</span>'}</h3><p class="desc">${p.available ? esc(p.descr) : 'Volta amanhã'}</p></div><div style="display:flex;align-items:center;gap:12px"><p class="price">${p.price}</p><button class="add" type="button" data-add="${p.id}" ${p.available ? '' : 'disabled'} aria-label="Adicionar ${esc(p.name)} por ${brl(p.price)}">+</button></div></article>`;
  $('#menu').innerHTML = (feat.length ? `<div class="feat">${feat.map(p => card(p, p.id === 'batata')).join('')}</div>` : '') + `<div class="list">${rest.map(row).join('')}</div>`;
  badge();
}
function badge() {
  const n = count(); $('#count').textContent = n; $('#bar-n').textContent = n; $('#bar-t').textContent = brl(sub());
  $('#bar').hidden = n === 0 || $('#sheet').open;
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-add]');
  if (a) {
    if (!store?.is_open) return toast('A loja está fechada agora. Dá para olhar o cardápio com calma.');
    cart.set(a.dataset.add, (cart.get(a.dataset.add) || 0) + 1); badge(); toast('Adicionado ao pedido'); return;
  }
  const t = e.target.closest('[data-cat]'); if (t) { cat = t.dataset.cat; render(); }
});
$('#open-cart').onclick = $('#bar').onclick = () => openSheet();
$('#wa-store').onclick = e => { e.preventDefault(); window.open(`https://wa.me/${NC.wa}?text=${encodeURIComponent('Olá! Vim pela demonstração da Na Chapa Burger.')}`, '_blank', 'noopener'); };

const sheet = $('#sheet'), sin = $('#sheet-in');
sheet.addEventListener('close', badge);
sheet.addEventListener('click', e => { if (e.target === sheet) sheet.close(); });
let form = { mode: 'entrega', zone: '', address: '', name: '', phone: '', payment: 'pix', change: '', notes: '' };
function openSheet() { drawCart(); if (!sheet.open) sheet.showModal(); badge(); }
function totals() { const s = sub(); const z = zones.find(z => z.name === form.zone); const fee = form.mode === 'entrega' && z ? z.fee : 0; return { s, fee, t: s + fee }; }
function drawCart(errs = {}, banner = '') {
  if (!cart.size) { sin.innerHTML = `<div class="head"><h2 id="sheet-t">Seu pedido</h2><button class="x" type="button" data-close aria-label="Fechar">×</button></div><div class="box" style="margin-top:18px">Seu pedido está vazio. <a href="#cardapio" data-close>Ver cardápio</a></div>`; return; }
  const T = totals();
  const lines = [...cart].map(([id, q]) => { const p = find(id); return `<div class="line"><div><span class="n">${esc(p.name)}</span><small>${brl(p.price)}</small></div><div class="qty"><button type="button" data-q="${id}" data-d="-1" aria-label="Tirar um ${esc(p.name)}">−</button><span aria-live="polite">${q}</span><button type="button" data-q="${id}" data-d="1" aria-label="Mais um ${esc(p.name)}">+</button></div></div>`; }).join('');
  const f = (k, label, input, hint = '') => `<div class="field${errs[k] ? ' bad' : ''}"><label for="f-${k}">${label}</label>${input}${errs[k] ? `<p class="err" id="e-${k}">${errs[k]}</p>` : hint}</div>`;
  const ent = form.mode === 'entrega';
  sin.innerHTML = `<div class="head"><h2 id="sheet-t">Seu pedido</h2><button class="x" type="button" data-close aria-label="Fechar">×</button></div>
  ${banner}<div>${lines}</div>
  <form id="form" novalidate>
  <fieldset><legend>Como vai receber?</legend><div class="seg"><label><input type="radio" name="mode" value="entrega" ${ent ? 'checked' : ''}>Entrega</label><label><input type="radio" name="mode" value="retirada" ${ent ? '' : 'checked'}>Retirada</label></div></fieldset>
  ${ent ? f('zone', 'Bairro', `<select id="f-zone" name="zone" aria-describedby="e-zone"><option value="">Escolha o bairro</option>${zones.map(z => `<option value="${esc(z.name)}" ${form.zone === z.name ? 'selected' : ''}>${esc(z.name)} · taxa ${brl(z.fee)}</option>`).join('')}<option value="__fora" ${form.zone === '__fora' ? 'selected' : ''}>Outro bairro</option></select>`) : ''}
  ${ent ? f('address', 'Endereço com número', `<input id="f-address" name="address" autocomplete="street-address" maxlength="100" value="${esc(form.address)}" aria-describedby="e-address">`) : ''}
  <div class="two">${f('name', 'Seu nome', `<input id="f-name" name="name" autocomplete="given-name" maxlength="40" value="${esc(form.name)}" aria-describedby="e-name">`)}${f('phone', 'WhatsApp', `<input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="16" value="${esc(form.phone)}" aria-describedby="e-phone">`)}</div>
  <fieldset><legend>Pagamento na ${ent ? 'entrega' : 'retirada'}</legend><div class="pay">${[['pix', 'Pix'], ['cartao', 'Cartão'], ['dinheiro', 'Dinheiro']].map(([v, n]) => `<label><input type="radio" name="payment" value="${v}" ${form.payment === v ? 'checked' : ''}>${n}</label>`).join('')}</div></fieldset>
  ${form.payment === 'dinheiro' ? f('change', 'Troco para quanto? (opcional)', `<input id="f-change" name="change" inputmode="numeric" maxlength="4" value="${esc(form.change)}" aria-describedby="e-change">`) : ''}
  ${f('notes', 'Observações', `<textarea id="f-notes" name="notes" maxlength="200">${esc(form.notes)}</textarea>`)}
  <div class="sum"><div><span>Itens</span><span>${brl(T.s)}</span></div>${ent ? `<div><span>Entrega${form.zone && form.zone !== '__fora' ? ' · ' + esc(form.zone) : ''}</span><span>${T.fee || form.zone ? brl(T.fee) : '—'}</span></div>` : ''}<div class="t"><span>Total</span><b>${brl(T.t)}</b></div></div>
  <button class="send" type="submit">Enviar pedido · ${brl(T.t)}</button>
  <p class="note">Ao enviar, o pedido entra no painel da loja e o WhatsApp abre com a mensagem pronta. É uma demonstração: use nome e endereço de teste, porque os pedidos ficam visíveis no painel aberto e somem a cada hora. Nada é cobrado nem entregue.</p></form>`;
  const first = sin.querySelector('.bad input, .bad select'); if (first) first.focus();
}
function readForm() { const fd = new FormData($('#form')); for (const k of ['mode', 'zone', 'address', 'name', 'phone', 'payment', 'change', 'notes']) if (fd.has(k)) form[k] = String(fd.get(k)).trim(); }
sin.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) { sheet.close(); return; }
  const q = e.target.closest('[data-q]'); if (!q) return;
  if ($('#form')) readForm();
  const n = (cart.get(q.dataset.q) || 0) + Number(q.dataset.d); n > 0 ? cart.set(q.dataset.q, Math.min(n, 20)) : cart.delete(q.dataset.q);
  drawCart(); badge();
});
sin.addEventListener('change', e => { if (!$('#form')) return; if (['mode', 'payment', 'zone'].includes(e.target.name)) { readForm(); drawCart(); } });
const MSG = { loja_fechada: 'A loja está fechada agora. Tente de novo quando abrir.', muitos_pedidos: 'Muitos pedidos de teste em pouco tempo. Tente de novo em alguns minutos.' };
sin.addEventListener('submit', async e => {
  e.preventDefault(); readForm();
  const errs = {}, digits = form.phone.replace(/\D/g, '');
  if (form.name.length < 2) errs.name = 'Informe seu nome.';
  if (digits.length < 10 || digits.length > 11) errs.phone = 'Informe o WhatsApp com DDD.';
  if (form.mode === 'entrega') {
    if (!form.zone) errs.zone = 'Escolha o bairro.';
    else if (form.zone === '__fora') errs.zone = 'Ainda não entregamos nesse bairro. Escolha retirada no balcão ou fale com a loja no WhatsApp.';
    if (form.address.length < 5) errs.address = 'Informe a rua e o número.';
  }
  const T = totals();
  if (form.payment === 'dinheiro' && form.change && (!/^\d+$/.test(form.change) || Number(form.change) < T.t)) errs.change = `O troco precisa ser a partir de ${brl(T.t)}.`;
  if (Object.keys(errs).length) return drawCart(errs);
  const btn = e.submitter || sin.querySelector('.send'); btn.disabled = true; btn.textContent = 'Enviando…';
  try {
    const r = await ncApi.rpc('nc_place_order', { p: { name: form.name, phone: form.phone, mode: form.mode, zone: form.zone, address: form.address, payment: form.payment, change_for: form.change, notes: form.notes, items: [...cart].map(([id, qty]) => ({ id, qty })) } });
    success(r);
  } catch (err) {
    const c = err.code || '';
    if (c.startsWith('esgotado:')) { await load(); return drawCart({}, `<div class="box bad" role="alert"><strong>${esc(c.slice(9))} acabou de esgotar.</strong><br>Tire do pedido e envie de novo.</div>`); }
    drawCart({}, `<div class="box bad" role="alert"><strong>${esc(MSG[c] || 'Não conseguimos enviar o pedido.')}</strong><br>${MSG[c] ? '' : 'Confira a internet e tente de novo. Seu pedido continua salvo aqui.'}</div>`);
  }
});
function success(r) {
  const num = String(r.num).padStart(3, '0');
  const lines = r.items.map(i => `${i.qty}x ${i.name}`).join('\n');
  const msg = `Pedido #${num} · Na Chapa Burger (demonstração)\n${lines}\n${form.mode === 'entrega' ? 'Entrega: ' + form.address + ' · ' + form.zone : 'Retirada no balcão'}\nPagamento: ${{ pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' }[form.payment]}${form.change ? ' · troco para ' + brl(form.change) : ''}${form.notes ? '\nObs: ' + form.notes : ''}\nTotal: ${brl(r.total)}\nNome: ${form.name}`;
  const wa = `https://wa.me/${NC.wa}?text=${encodeURIComponent(msg)}`;
  cart.clear(); badge();
  sin.innerHTML = `<div class="ok"><div class="head"><span class="tag">PEDIDO #${num}</span><button class="x" type="button" data-close aria-label="Fechar">×</button></div><p class="big" id="sheet-t">Tá na chapa.</p><p>A loja já recebeu seu pedido. Se o WhatsApp não abriu, toque abaixo.</p><div class="box"><strong>${form.mode === 'entrega' ? esc(form.address) + ' · ' + esc(form.zone) : 'Retirada no balcão'}</strong><br>Total ${brl(r.total)} · ${{ pix: 'Pix', cartao: 'Cartão', dinheiro: 'Dinheiro' }[form.payment]}</div><a class="cta fill" href="${wa}" target="_blank" rel="noopener">Abrir o WhatsApp de novo</a><a class="cta" href="painel/" target="_blank" rel="noopener">Ver o pedido chegar no painel da loja</a></div>`;
  window.open(wa, '_blank', 'noopener');
}
load();
})();
