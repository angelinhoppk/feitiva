// Pedido pelo sistema (RPC request_order) quando site-config.js estiver preenchido; senão não faz nada e o WhatsApp segue.
// Resposta perdida: idempotencyKey + trackingSecret são gerados no navegador ANTES do 1º envio e reaproveitados
// no reenvio do MESMO pedido. Ficam só em memória (nada em URL, localStorage ou console).
import { SITE } from '../site-config.js';

if (SITE.SUPABASE_URL && SITE.SUPABASE_ANON_KEY) init();

function init() {
  const base = SITE.SUPABASE_URL.replace(/\/$/, '') + '/rest/v1/rpc/';
  const rpc = async (fn, args) => {
    const res = await fetch(base + fn, { method: 'POST', headers: { apikey: SITE.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    let data = null; try { data = JSON.parse(await res.text()); } catch { /* corpo vazio ou HTML */ }
    if (!res.ok) { const e = new Error(data?.message || `erro ${res.status}`); e.status = res.status; throw e; }
    return data;
  };
  const form = document.getElementById('form'), err = document.getElementById('err'), ok = document.getElementById('ok');
  const btn = form.querySelector('button[type=submit]');
  const waHref = 'https://wa.me/' + (SITE.WHATSAPP || '');
  let catalog = null, attempt = null;

  // campos que o pedido pelo sistema precisa (o WhatsApp já tinha o telefone)
  form.elements.nome.closest('.f').insertAdjacentHTML('afterend',
    '<div class="f full"><label for="tel">WhatsApp para contato</label><input id="tel" name="tel" type="tel" autocomplete="tel" inputmode="tel" placeholder="(11) 90000-0000" required></div>' +
    '<div class="f full" id="f-end" hidden><label for="endereco">Endereço de entrega</label><input id="endereco" name="endereco" autocomplete="street-address" maxlength="300"></div>');
  const fEnd = document.getElementById('f-end');
  form.addEventListener('change', (e) => { if (e.target.name === 'entrega') fEnd.hidden = e.target.value !== 'Entrega'; });

  rpc('public_catalog', {}).then((items) => {
    catalog = new Map(items.map((p) => [p.name, p]));
    const brl = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    document.querySelectorAll('a[data-bolo]').forEach((a) => {
      const p = catalog.get(a.dataset.bolo), price = a.closest('.row')?.querySelector('.price');
      if (p && price && p.priceCents != null) price.lastChild.textContent = brl(p.priceCents);
    });
    btn.textContent = 'Enviar pedido';
    btn.insertAdjacentHTML('afterend', `<p class="small" style="margin:8px 0 0">Prefere conversar? <a href="${waHref}" target="_blank" rel="noopener">Fale pelo WhatsApp</a>.</p>`);
  }).catch(() => { catalog = null; }); // sem catálogo: o formulário continua no fluxo WhatsApp

  const secret = () => { const b = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const show = (el, html) => { el.innerHTML = html; el.hidden = false; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // captura antes do handler do WhatsApp; bolo fora do catálogo (ex.: personalizado) segue pelo WhatsApp
  document.addEventListener('submit', async (e) => {
    if (e.target !== form || !catalog) return;
    const f = new FormData(form), prod = catalog.get(f.get('bolo'));
    if (!prod) return;
    e.preventDefault(); e.stopImmediatePropagation();
    ok.hidden = true;
    const entrega = f.get('entrega') === 'Entrega';
    const missing = [['pessoas', 'quantas pessoas'], ['data', 'a data'], ['nome', 'seu nome'], ['tel', 'seu WhatsApp']].concat(entrega ? [['endereco', 'o endereço']] : []).filter(([k]) => !String(f.get(k) || '').trim());
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    if (missing.length) {
      missing.forEach(([k]) => form.elements[k].setAttribute('aria-invalid', 'true'));
      show(err, 'Falta preencher: ' + missing.map((m) => m[1]).join(', ') + '.'); form.elements[missing[0][0]].focus(); return;
    }
    err.hidden = true;
    const payload = { name: f.get('nome').trim(), phone: f.get('tel').trim(), date: f.get('data'), fulfillment: entrega ? 'entrega' : 'retirada',
      address: entrega ? f.get('endereco').trim() : null, notes: [f.get('pessoas'), f.get('obs').trim()].filter(Boolean).join(' · '),
      items: [{ slug: prod.slug, qty: 1 }] };
    const sig = JSON.stringify(payload);
    if (!attempt || attempt.sig !== sig) attempt = { sig, key: crypto.randomUUID(), secret: secret() }; // pedido mudou = nova chave
    btn.disabled = true;
    try {
      const r = await rpc('request_order', { payload: { ...payload, idempotencyKey: attempt.key, trackingSecret: attempt.secret } });
      show(ok, `<b>Pedido ${esc(r.code)} recebido.</b> A confeitaria vai responder pelo WhatsApp com o orçamento — nada foi cobrado.<br>
        Guarde sua chave de acompanhamento: <code>${esc(attempt.secret)}</code><br>
        <a href="acompanhar.html">Acompanhar pedido</a>`);
      attempt = null; form.reset(); fEnd.hidden = true;
    } catch (ex) {
      if (!ex.status || ex.status >= 500) {
        show(err, 'Não recebemos a confirmação (conexão instável). Toque em <b>Enviar pedido</b> de novo: o mesmo pedido não será duplicado. ' +
          `Se preferir, <a href="${waHref}" target="_blank" rel="noopener">fale pelo WhatsApp</a>.`);
      } else {
        if (/já foi usada/.test(ex.message)) attempt = null;
        show(err, esc(ex.message.charAt(0).toUpperCase() + ex.message.slice(1)) + '.');
      }
    } finally { btn.disabled = false; }
  }, true);
}
