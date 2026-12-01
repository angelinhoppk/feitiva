// Pedido pelo sistema (RPC request_order) quando site-config.js estiver preenchido; senão não faz nada e o WhatsApp segue.
// Resposta perdida: idempotencyKey + trackingSecret são gerados no navegador ANTES do 1º envio e reaproveitados
// no reenvio do MESMO pedido. Ficam só em memória (nada em URL, localStorage ou console).
import { SITE } from '../site-config.js';
import { mountCatalog } from './public-catalog.js';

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
  const waHref = /^\d{12,15}$/.test(SITE.WHATSAPP) ? 'https://wa.me/' + SITE.WHATSAPP : null;
  let catalog = null, attempt = null;
  // CAPTCHA (Turnstile) + gateway: só quando configurados; o token é de uso único e vai junto do pedido
  const gateway = /^https:\/\//.test(SITE.ORDER_GATEWAY_URL || '') && SITE.TURNSTILE_SITE_KEY ? SITE.ORDER_GATEWAY_URL : null;
  let captchaToken = null, captchaWidget = null;
  if (gateway) {
    const box = document.createElement('div'); box.className = 'f full'; box.id = 'captcha';
    btn.before(box);
    window.mrTurnstileReady = () => {
      captchaWidget = window.turnstile.render('#captcha', { sitekey: SITE.TURNSTILE_SITE_KEY, callback: (t) => { captchaToken = t; }, 'expired-callback': () => { captchaToken = null; } });
    };
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=mrTurnstileReady&render=explicit'; s.async = true; s.defer = true;
    document.head.append(s);
  }
  const sendOrder = async (payload) => {
    if (!gateway) return rpc('request_order', { payload });
    if (!captchaToken) { const e = new Error('confirme a verificação anti-robô antes de enviar'); e.status = 400; throw e; }
    const token = captchaToken; captchaToken = null;
    try {
      const res = await fetch(gateway, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ payload, turnstileToken: token }) });
      let data = null; try { data = JSON.parse(await res.text()); } catch { /* corpo não JSON */ }
      if (!res.ok) { const e = new Error(data?.message || `erro ${res.status}`); e.status = res.status; throw e; }
      return data;
    } finally { if (captchaWidget != null) window.turnstile.reset(captchaWidget); }
  };
  const list = document.getElementById('prods');
  const status = document.getElementById('catalog-status');
  const productSelect = form.elements.bolo;
  const dateSelect = document.createElement('select');
  dateSelect.id = dateSelect.name = 'data';
  dateSelect.required = true;
  form.elements.data.replaceWith(dateSelect);
  const dateStatus = document.createElement('p');
  dateStatus.setAttribute('role', 'status');
  dateSelect.after(dateStatus);
  dateSelect.setAttribute('aria-describedby', 'availability-status');
  dateStatus.id = 'availability-status';
  let availabilityRequest = 0;
  async function refreshDates() {
    const request = ++availabilityRequest;
    const previous = dateSelect.value;
    const selected = productSelect.value;
    dateSelect.disabled = true;
    dateSelect.replaceChildren(new Option('Selecione o bolo primeiro', ''));
    dateStatus.textContent = '';
    if (!catalog?.has(selected)) return;
    dateStatus.textContent = 'Consultando datas disponíveis…';
    const ids = new FormData(form).getAll('catalogOption').filter(Boolean);
    try {
      const dates = await rpc('public_available_dates', { product_slug: selected, option_ids: ids });
      if (request !== availabilityRequest) return;
      dateSelect.replaceChildren(new Option('Selecione', ''), ...dates.map((date) =>
        new Option(date.split('-').reverse().join('/'), date)));
      if (dates.includes(previous)) dateSelect.value = previous;
      dateSelect.disabled = dates.length === 0;
      dateStatus.textContent = dates.length ? 'A data será validada ao enviar o pedido.' : 'Nenhuma data disponível para esta seleção.';
    } catch {
      if (request === availabilityRequest) dateStatus.textContent = 'Não foi possível consultar as datas. Selecione o bolo novamente.';
    }
  }
  refreshDates();
  document.getElementById('assinatura').hidden = true;
  list.replaceChildren();
  productSelect.replaceChildren(new Option('Carregando cardápio…', ''));
  status.textContent = 'Carregando cardápio…';
  btn.disabled = true;
  const optionsBox = document.createElement('div');
  optionsBox.id = 'catalog-options';
  optionsBox.className = 'f full';
  optionsBox.hidden = true;
  productSelect.closest('.f').after(optionsBox);

  // campos que o pedido pelo sistema precisa (o WhatsApp já tinha o telefone)
  form.elements.nome.closest('.f').insertAdjacentHTML('afterend',
    '<div class="f full"><label for="tel">WhatsApp para contato</label><input id="tel" name="tel" type="tel" autocomplete="tel" inputmode="tel" placeholder="(11) 90000-0000" required></div>' +
    '<div class="f full" id="f-end" hidden><label for="endereco">Endereço de entrega</label><input id="endereco" name="endereco" autocomplete="street-address" maxlength="300"></div>');
  const fEnd = document.getElementById('f-end');
  form.addEventListener('change', (e) => { if (e.target.name === 'entrega') fEnd.hidden = e.target.value !== 'Entrega'; });

  rpc('public_catalog', {}).then((items) => {
    catalog = mountCatalog(list, productSelect, optionsBox, items);
    productSelect.addEventListener('change', refreshDates);
    optionsBox.addEventListener('change', refreshDates);
    refreshDates();
    status.textContent = catalog.size ? 'O valor final será confirmado no orçamento.' : 'Nenhum produto disponível para encomenda.';
    btn.textContent = 'Enviar pedido';
    btn.disabled = !catalog.size;
    if (waHref) btn.insertAdjacentHTML('afterend', `<p class="small">Prefere conversar? <a href="${waHref}" target="_blank" rel="noopener noreferrer">Fale pelo WhatsApp</a>.</p>`);
  }).catch(() => {
    catalog = null;
    list.replaceChildren();
    productSelect.replaceChildren(new Option('Cardápio indisponível', ''));
    status.textContent = 'Não foi possível carregar o cardápio. Recarregue a página para tentar novamente.';
  });

  const secret = () => { const b = crypto.getRandomValues(new Uint8Array(24)); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const show = (el, html) => { el.innerHTML = html; el.hidden = false; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // O formulário conectado usa somente produtos do catálogo autorizado.
  document.addEventListener('submit', async (e) => {
    if (e.target !== form) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (btn.disabled) return;
    const f = new FormData(form), prod = catalog?.get(f.get('bolo'));
    ok.hidden = true;
    const entrega = f.get('entrega') === 'Entrega';
    const missing = [['bolo', 'o bolo'], ['pessoas', 'quantas pessoas'], ['data', 'a data'], ['nome', 'seu nome'], ['tel', 'seu WhatsApp']].concat(entrega ? [['endereco', 'o endereço']] : []).filter(([k]) => k === 'bolo' ? !prod : !String(f.get(k) || '').trim());
    form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
    if (missing.length) {
      missing.forEach(([k]) => form.elements[k].setAttribute('aria-invalid', 'true'));
      show(err, 'Falta preencher: ' + missing.map((m) => m[1]).join(', ') + '.'); form.elements[missing[0][0]].focus(); return;
    }
    err.hidden = true;
    const options = f.getAll('catalogOption').filter(Boolean);
    if (options.length > 6) {
      show(err, 'Escolha até seis opções para o bolo.');
      return;
    }
    const payload = { name: f.get('nome').trim(), phone: f.get('tel').trim(), date: f.get('data'), fulfillment: entrega ? 'entrega' : 'retirada',
      address: entrega ? f.get('endereco').trim() : null, notes: [f.get('pessoas'), f.get('obs').trim()].filter(Boolean).join(' · '),
      items: [{ slug: prod.slug, qty: 1, options }] };
    const sig = JSON.stringify(payload);
    if (!attempt || attempt.sig !== sig) attempt = { sig, key: crypto.randomUUID(), secret: secret() }; // pedido mudou = nova chave
    btn.disabled = true;
    try {
      const r = await sendOrder({ ...payload, idempotencyKey: attempt.key, trackingSecret: attempt.secret });
      show(ok, `<b>Pedido ${esc(r.code)} recebido.</b> A confeitaria vai responder pelo WhatsApp com o orçamento — nada foi cobrado.<br>
        Guarde sua chave de acompanhamento: <code>${esc(attempt.secret)}</code><br>
        <a href="acompanhar.html">Acompanhar pedido</a>`);
      attempt = null; form.reset(); productSelect.dispatchEvent(new Event('change')); fEnd.hidden = true;
    } catch (ex) {
      if (!ex.status || ex.status >= 500) {
        show(err, 'Não recebemos a confirmação (conexão instável). Toque em <b>Enviar pedido</b> de novo: o mesmo pedido não será duplicado. ' +
          (waHref ? `Se preferir, <a href="${waHref}" target="_blank" rel="noopener noreferrer">fale pelo WhatsApp</a>.` : ''));
      } else {
        if (/já foi usada/.test(ex.message)) attempt = null;
        if (/sem disponibilidade/.test(ex.message)) refreshDates();
        show(err, esc(ex.message.charAt(0).toUpperCase() + ex.message.slice(1)) + '.');
      }
    } finally { btn.disabled = false; }
  }, true);
}
