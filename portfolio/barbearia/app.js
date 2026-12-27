(() => {
  const $app = document.getElementById('app');
  const F = bbFmt, E = F.esc;
  const ss = { get: k => { try { return JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { return null; } },
               set: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  const S = { cat: null, service: null, barber: null, day: null, slots: [], slot: null, notice: null,
              contact: ss.get('bb-contact') || { name: 'Cliente (exemplo)', phone: '(11) 90000-0000' }, pollT: null, tickT: null };

  // ── status page (token lives in the URL fragment, never sent to a server log) ──
  const tokenFromHash = () => (location.hash.match(/s=([A-Za-z0-9_-]{32,128})/) || [])[1];

  async function boot() {
    window.addEventListener('hashchange', route);
    try { S.cat = await bbApi.rpc('bb_public_catalog', { p_shop: BB.shop }); }
    catch (e) { return fail('Não foi possível carregar a barbearia agora.', boot); }
    S.service = S.cat.services[0] && S.cat.services[0].id;
    S.day = S.cat.shop.today;
    route();
  }
  function route() { clearTimers(); tokenFromHash() ? showStatus(tokenFromHash()) : showChoose(); }
  function clearTimers() { clearTimeout(S.pollT); clearInterval(S.tickT); }
  function fail(msg, retry) {
    $app.innerHTML = `<div class="alert err">${E(msg)}</div><button class="btn ghost" id="retry">Tentar de novo</button>`;
    document.getElementById('retry').onclick = retry;
  }

  // ── step 1: service, barber, day, slot ──
  function days() {
    const out = [], base = new Date(S.cat.shop.today + 'T12:00:00');
    for (let i = 0; i < 7; i++) { const d = new Date(base); d.setDate(d.getDate() + i); out.push(d); }
    return out;
  }
  async function showChoose() {
    const svc = S.cat.services, bars = S.cat.barbers;
    $app.innerHTML = `
      <span class="kick">Passo 1 de 2</span><h1>Agende seu horário</h1>
      ${S.notice ? `<div class="alert warn">${S.notice}</div>` : ''}
      <h2>Serviço</h2><div class="chips">${svc.map(s => `<button class="chip" data-svc="${s.id}" aria-pressed="${s.id === S.service}">${E(s.name)}</button>`).join('')}</div>
      <h2>Profissional</h2><div class="chips"><button class="chip" data-bar="" aria-pressed="${!S.barber}">Qualquer profissional</button>${bars.map(b => `<button class="chip" data-bar="${b.id}" aria-pressed="${b.id === S.barber}">${E(b.name)}</button>`).join('')}</div>
      <h2>Dia</h2><div class="days">${days().map(d => { const y = d.toISOString().slice(0, 10);
        return `<button class="day" data-day="${y}" aria-pressed="${y === S.day}">${d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').toUpperCase()}<b>${d.getDate()}</b></button>`; }).join('')}</div>
      <div class="row" style="margin-top:20px;align-items:baseline"><h2 style="margin:0">Horários livres</h2><span class="note">horário de Brasília</span></div>
      <div class="slots" id="slots" style="margin-top:10px"><p class="note">Buscando horários…</p></div>
      ${myBookingsLink()}`;
    S.notice = null;
    $app.querySelectorAll('[data-svc]').forEach(b => b.onclick = () => { S.service = b.dataset.svc; showChoose(); });
    $app.querySelectorAll('[data-bar]').forEach(b => b.onclick = () => { S.barber = b.dataset.bar || null; showChoose(); });
    $app.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { S.day = b.dataset.day; showChoose(); });
    loadSlots();
  }
  async function loadSlots() {
    const box = document.getElementById('slots');
    try {
      S.slots = await bbApi.rpc('bb_available_slots', { p_shop: BB.shop, p_service: S.service, p_day: S.day, p_barber: S.barber });
    } catch (e) {
      box.innerHTML = `<div class="alert err">Não conseguimos buscar os horários. Isso não quer dizer que o dia está cheio.</div><button class="btn ghost" id="rs">Tentar de novo</button>`;
      document.getElementById('rs').onclick = loadSlots; return;
    }
    if (!S.slots.length) { box.innerHTML = `<div class="empty">Nenhum horário livre neste dia${S.barber ? ' com esse profissional' : ''}. Tente outro dia${S.barber ? ' ou “Qualquer profissional”' : ''}.</div>`; return; }
    const svcName = (S.cat.services.find(s => s.id === S.service) || {}).name;
    box.innerHTML = S.slots.slice(0, 40).map((s, i) => `
      <button class="slot" data-i="${i}"><strong class="t">${F.time(s.start_at)}</strong>
        <span class="who"><b>${E(s.barber_name)}</b><small>${E(svcName)} · ${s.duration_minutes} min · até ${F.time(s.end_at)}</small></span>
        <strong>${F.brl(s.price_cents)}</strong></button>`).join('');
    box.querySelectorAll('.slot').forEach(b => b.onclick = () => { S.slot = { ...S.slots[+b.dataset.i], service_name: svcName }; newAttempt(); showSummary(); });
  }

  // One idempotency key + status token per attempt; reused by every retry of that same attempt.
  function newAttempt() { S.attempt = { key: bbUuid(), token: bbRandom(43) }; ss.set('bb-attempt', { ...S.attempt, slot: S.slot }); }

  // ── step 2: confirm terms and contact ──
  function showSummary(msg) {
    const s = S.slot;
    $app.innerHTML = `
      <button class="linkbtn" id="back">← Voltar aos horários</button>
      <span class="kick" style="display:block;margin-top:8px">Passo 2 de 2</span><h1>Confira antes de pedir</h1>
      <section class="box" aria-label="Resumo">
        <div><strong style="font-size:17px">${E(s.barber_name)}</strong><div class="note">${E(s.service_name)}</div></div>
        <div class="grid2"><div><span>Data</span><strong>${F.dayLong(s.start_at)}</strong></div><div><span>Horário</span><strong>${F.time(s.start_at)} às ${F.time(s.end_at)}</strong></div>
          <div><span>Duração</span><strong>${s.duration_minutes} min</strong></div><div><span>Valor</span><strong style="color:var(--gold)">${F.brl(s.price_cents)}</strong></div></div>
        <span class="note">Pagamento na barbearia. Horário de Brasília.</span>
      </section>
      ${msg || ''}
      <form id="f" novalidate>
        <label for="nm">Seu nome</label><input type="text" id="nm" autocomplete="name" required maxlength="80" value="${E(S.contact.name)}">
        <label for="ph">WhatsApp</label><input type="tel" id="ph" autocomplete="tel" inputmode="tel" required placeholder="(11) 98765-4321" value="${E(S.contact.phone)}">
        <p class="note">É por ele que você confirma o horário.</p>
        <p class="note"><strong>Demonstração:</strong> nome e WhatsApp já vêm com dados de exemplo. Não use os seus: o agendamento aparece no painel aberto da demonstração e é apagado em até 24 horas. <a href="/privacidade/" style="color:inherit">Privacidade</a></p>
        <div id="ferr"></div>
        <button class="btn" id="go">Pedir este horário</button>
        <p class="note" style="text-align:center">Seguramos o horário por ${S.cat.shop.hold_minutes} min enquanto você confirma no WhatsApp.</p>
      </form>`;
    document.getElementById('back').onclick = () => { showChoose(); };
    document.getElementById('f').onsubmit = submit;
  }
  async function submit(ev) {
    ev.preventDefault();
    const name = document.getElementById('nm').value.trim(), phone = document.getElementById('ph').value.trim();
    S.contact = { name, phone }; ss.set('bb-contact', S.contact);
    const err = document.getElementById('ferr'), btn = document.getElementById('go');
    if (name.length < 2) { err.innerHTML = `<div class="alert err">Escreva seu nome.</div>`; return; }
    if (phone.replace(/\D/g, '').length < 10) { err.innerHTML = `<div class="alert err">Confira o WhatsApp com DDD.</div>`; return; }
    btn.disabled = true; btn.textContent = 'Guardando seu horário…'; err.innerHTML = '';
    const s = S.slot, body = { p_shop: BB.shop, p_offering: s.offering_id, p_start: s.start_at, p_name: name, p_phone: phone,
      p_expected_price_cents: s.price_cents, p_expected_duration_minutes: s.duration_minutes,
      p_idempotency_key: S.attempt.key, p_status_token: S.attempt.token };
    let r, tries = 0;
    while (true) {
      try { r = await bbApi.rpc('bb_request_booking', body); break; }
      catch (e) {
        // the request may have committed even if the answer was lost: retry with the SAME key
        if (++tries < 3) { await new Promise(ok => setTimeout(ok, 800 * tries)); continue; }
        btn.disabled = false; btn.textContent = 'Tentar de novo';
        err.innerHTML = `<div class="alert err">A conexão falhou. Toque em “Tentar de novo”: se o pedido já tiver sido feito, você volta para ele, sem pedido duplicado.</div>`;
        return;
      }
    }
    btn.disabled = false; btn.textContent = 'Pedir este horário';
    if (r.status === 'created' || r.status === 'existing') {
      remember(S.attempt.token, r.booking);
      location.hash = 's=' + S.attempt.token; return;
    }
    if (r.status === 'terms_changed') {
      const before = s; S.slot = { ...s, price_cents: r.offering.price_cents, duration_minutes: r.offering.duration_minutes, end_at: r.offering.end_at };
      newAttempt();
      const parts = [];
      if (before.price_cents !== r.offering.price_cents) parts.push(`o valor era ${F.brl(before.price_cents)} e agora é ${F.brl(r.offering.price_cents)}`);
      if (before.duration_minutes !== r.offering.duration_minutes) parts.push(`a duração era ${before.duration_minutes} min e agora é ${r.offering.duration_minutes} min`);
      return showSummary(`<div class="alert warn" role="status"><b>O barbeiro mudou as condições desde que você abriu a página.</b><br>${E(parts.join('; '))}. Confira e toque em pedir de novo.</div>`);
    }
    if (r.status === 'slot_unavailable') { S.notice = `<b>Esse horário acabou de ser pego ou saiu da agenda.</b> Veja os horários livres agora; seu nome e WhatsApp continuam preenchidos.`; return showChoose(); }
    const msgs = { rate_limited: 'Muitos pedidos com este WhatsApp na última hora. Tente mais tarde ou fale com a barbearia.',
      too_many_holds: 'Você já tem horários aguardando confirmação. Confirme ou espere expirar antes de pedir outro.',
      offering_unavailable: 'Esse serviço não está mais disponível com esse profissional.', invalid: 'Confira os dados e tente de novo.',
      idempotency_mismatch: 'Algo mudou no pedido. Toque em pedir de novo.' };
    if (r.status === 'idempotency_mismatch') newAttempt();
    err.innerHTML = `<div class="alert err">${E(msgs[r.status] || 'Não foi possível pedir esse horário.')}${r.field === 'phone' ? ' O WhatsApp precisa ser um celular com DDD.' : ''}</div>`;
  }

  function remember(token, b) {
    let mine = []; try { mine = JSON.parse(localStorage.getItem('bb-mine') || '[]'); } catch (e) {}
    mine = mine.filter(m => m.token !== token); mine.unshift({ token, ref: b.reference, start: b.start_at });
    try { localStorage.setItem('bb-mine', JSON.stringify(mine.slice(0, 10))); } catch (e) {}
  }
  function myBookingsLink() {
    let mine = []; try { mine = JSON.parse(localStorage.getItem('bb-mine') || '[]'); } catch (e) {}
    mine = mine.filter(m => new Date(m.start) > Date.now() - 864e5);
    if (!mine.length) return '';
    return `<h2>Seus pedidos neste aparelho</h2><div class="chips">${mine.map(m => `<a class="chip" style="display:inline-flex;align-items:center;text-decoration:none" href="#s=${m.token}">${E(m.ref)} · ${F.day(m.start)} ${F.time(m.start)}</a>`).join('')}</div>`;
  }

  // ── status: always the persisted state ──
  async function showStatus(token) {
    let r;
    try { r = await bbApi.rpc('bb_booking_status', { p_status_token: token }); }
    catch (e) { return fail('Não conseguimos consultar seu pedido agora. Ele continua guardado; tente de novo.', () => showStatus(token)); }
    if (r.status !== 'ok') { $app.innerHTML = `<div class="alert err">Pedido não encontrado neste link.</div><a class="btn ghost" href="./">Escolher um horário</a>`; return; }
    const b = r.booking, msg = encodeURIComponent(`Olá! Quero confirmar meu agendamento ${b.reference}.`);
    const wa = `https://wa.me/${r.whatsapp_number.replace(/\D/g, '')}?text=${msg}`, waNum = F.phone(r.whatsapp_number);
    const head = `<div class="row" style="align-items:center"><span class="note">Pedido</span><span class="ref">${E(b.reference)}</span></div>`;
    const lines = `<div class="box" style="margin-top:14px"><div class="row"><span>${E(b.barber_name)} · ${E(b.service_name)}</span><span>${F.brl(b.price_cents)}</span></div>
      <div class="row"><span>${F.dayLong(b.start_at)} · ${F.time(b.start_at)} às ${F.time(b.end_at)}</span><span>${b.duration_minutes} min</span></div></div>`;
    let html = '';
    if (b.status === 'pending_whatsapp') {
      html = `${head}<p><span class="badge pend">◷ Aguardando confirmação pelo WhatsApp</span></p>
        <h1>Falta um passo: mande a mensagem no WhatsApp</h1>
        <p style="color:var(--tx2)">Seu horário está guardado. Ele só fica <b>confirmado</b> quando a barbearia receber sua mensagem e confirmar.</p>
        <div class="box"><div class="row" style="align-items:center"><div><span class="note">Guardado por mais</span><div class="count" id="cd">--:--</div></div>
          <div style="text-align:right"><span class="note">Código do pedido</span><div class="ref">${E(b.reference)}</div><button class="linkbtn" id="cp">Copiar código</button></div></div></div>
        <a class="btn wa" href="${wa}" target="_blank" rel="noopener noreferrer">Confirmar pelo WhatsApp</a>
        ${lines}
        <p class="note" style="margin-top:14px"><b>O WhatsApp não abriu?</b> Mande o código ${E(b.reference)} para ${E(waNum)}. Este link continua mostrando seu pedido; guarde-o.</p>
        <p class="note">Se o tempo acabar, o horário volta a ficar livre e você escolhe outro sem digitar tudo de novo.</p>`;
    } else if (b.status === 'confirmed' || b.status === 'completed') {
      html = `${head}<p><span class="badge ok">✓ Agendamento confirmado</span></p><h1>Te esperamos, ${E(b.first_name)}!</h1>${lines}
        <p class="note" style="margin-top:14px">Pagamento na barbearia. Precisa mudar? Fale com a barbearia no WhatsApp ${E(waNum)}.</p>`;
    } else if (b.status === 'expired') {
      html = `${head}<p><span class="badge off">Tempo esgotado</span></p><h1>O horário não foi confirmado a tempo</h1>${lines}
        <p style="color:var(--tx2)">Ele voltou a ficar livre. Uma mensagem enviada agora não reativa este pedido.</p>
        <button class="btn" id="again">Escolher outro horário</button>`;
    } else if (b.status === 'rescheduled' && r.moved_to) {
      const m = r.moved_to;
      html = `${head}<p><span class="badge off">Remarcado</span></p><h1>Seu horário mudou</h1>
        <div class="box"><span class="note">Novo horário · ${E(m.reference)}</span><strong>${F.dayLong(m.start_at)} · ${F.time(m.start_at)} às ${F.time(m.end_at)}</strong><span>${E(m.barber_name)}</span></div>
        <p class="note" style="margin-top:12px">Antes era ${F.dayLong(b.start_at)} às ${F.time(b.start_at)}.</p>`;
    } else {
      const label = { cancelled: 'Cancelado', no_show: 'Não compareceu' }[b.status] || b.status;
      html = `${head}<p><span class="badge off">${E(label)}</span></p><h1>Este agendamento foi ${E(label.toLowerCase())}</h1>${lines}<a class="btn ghost" href="./">Escolher um horário</a>`;
    }
    $app.innerHTML = html + `<p style="margin-top:20px"><a href="./">← Início</a></p>`;
    const cp = document.getElementById('cp'); if (cp) cp.onclick = () => navigator.clipboard && navigator.clipboard.writeText(b.reference).then(() => cp.textContent = 'Copiado');
    const ag = document.getElementById('again'); if (ag) ag.onclick = () => { S.notice = 'Escolha um horário livre. Seu nome e WhatsApp continuam preenchidos.'; history.replaceState(null, '', location.pathname); route(); };
    if (b.status === 'pending_whatsapp') {
      // countdown is informational; at zero we just ask the server again
      const skew = new Date(r.now) - Date.now(), end = new Date(b.hold_expires_at);
      const tick = () => { const left = Math.max(0, end - (Date.now() + skew)); const el = document.getElementById('cd');
        if (el) el.textContent = String(Math.floor(left / 60000)).padStart(2, '0') + ':' + String(Math.floor(left / 1000) % 60).padStart(2, '0');
        if (left <= 0) { clearInterval(S.tickT); showStatus(token); } };
      tick(); S.tickT = setInterval(tick, 1000);
      S.pollT = setTimeout(() => { if (tokenFromHash() === token) { clearInterval(S.tickT); showStatus(token); } }, 10000);
    }
  }

  boot();
})();
