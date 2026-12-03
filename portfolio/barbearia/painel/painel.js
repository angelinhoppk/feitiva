(() => {
  const $ = id => document.getElementById(id), $app = $('app'), F = bbFmt, E = F.esc;
  const OFF = '-03:00';                                  // America/Sao_Paulo (no DST since 2019)
  const iso = (ymd, hm) => `${ymd}T${hm}:00${OFF}`;
  const addDays = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const today = () => F.ymd(new Date());
  const WD = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const STL = { pending_whatsapp: '◷ Aguardando confirmação pelo WhatsApp', confirmed: '✓ Agendamento confirmado', cancelled: '✕ Cancelado',
    expired: 'Expirado', rescheduled: '↪ Remarcado', completed: 'Atendido', no_show: 'Não compareceu' };
  const S = { view: 'today', day: today(), filter: 'all', barber: null, me: null, shop: null, staff: [], services: [], offerings: [], busy: false, pollT: null };

  // ───────── auth ─────────
  async function boot() {
    if (!bbApi.session()) return loginScreen();
    let w;
    try { w = await bbApi.rpc('bb_whoami', { p_shop: BB.shop }); }
    catch (e) { if (e.status === 401) { bbApi.saveSession(null); return loginScreen(); } return fatal('Não conseguimos falar com o servidor.', boot); }
    S.shop = w.shop;
    if (!w.me) return seatScreen(w.seats || []);
    S.me = w.me; if (S.me.role !== 'owner') S.barber = S.me.id;
    try {
      [S.staff, S.services, S.offerings] = await Promise.all([
        bbApi.get('bb_staff?select=id,name,role,takes_bookings,active&order=name'),
        bbApi.get('bb_services?select=id,name,active&order=sort'),
        bbApi.get('bb_offerings?select=id,barber_id,service_id,price_cents,duration_minutes,active,version')]);
    } catch (e) { return fatal('Não conseguimos carregar a equipe.', boot); }
    $('nav').hidden = false;
    $('who').innerHTML = `${E(S.me.name)} · ${S.me.role === 'owner' ? 'Dono' : 'Barbeiro'}<br><button class="linkbtn" id="swap">Trocar de pessoa</button> · <button class="linkbtn" id="out">Sair</button>`;
    $('swap').onclick = () => seatScreen(w.seats || []); $('out').onclick = () => { bbApi.saveSession(null); location.reload(); };
    document.querySelectorAll('#nav [data-v]').forEach(b => b.onclick = () => go(b.dataset.v));
    go('today');
  }
  function fatal(msg, retry) { $app.innerHTML = `<div class="err">${E(msg)}</div><div><button class="btn" id="rt">Tentar de novo</button></div>`; $('rt').onclick = retry; }
  function loginScreen(msg) {
    $('nav').hidden = true;
    $app.innerHTML = `<div class="login card"><h1>Painel da barbearia</h1>
      <p class="mut">Esta é uma demonstração. Entre como visitante ou crie um acesso de teste com seu e-mail.</p>
      ${msg ? `<div class="err">${E(msg)}</div>` : ''}
      <button class="btn dark" id="anon">Entrar como visitante</button>
      <hr style="border:0;border-top:1px solid #EEEAE3;width:100%">
      <label>E-mail<input type="email" id="em" autocomplete="email"></label>
      <label>Senha (mín. 6)<input type="password" id="pw" autocomplete="current-password"></label>
      <div class="bar"><button class="btn" id="in">Entrar</button><button class="btn" id="up">Criar acesso de teste</button></div></div>`;
    $('anon').onclick = async () => { try { await bbApi.auth('signup', {}); boot(); } catch (e) { loginScreen('Entrada de visitante desligada neste projeto. Use e-mail e senha.'); } };
    $('in').onclick = async () => { try { await bbApi.auth('token?grant_type=password', { email: $('em').value, password: $('pw').value }); boot(); } catch (e) { loginScreen('Não entrou: ' + e.message); } };
    $('up').onclick = async () => { try { const r = await bbApi.auth('signup', { email: $('em').value, password: $('pw').value });
      if (r.access_token) boot(); else loginScreen('Enviamos um e-mail de confirmação. Confirme e depois toque em Entrar.'); } catch (e) { loginScreen('Não criou: ' + e.message); } };
  }
  function seatScreen(seats) {
    $('nav').hidden = true;
    $app.innerHTML = `<div class="login card"><h1>Quem é você nesta demonstração?</h1>
      <p class="mut">Escolha um papel. O dono vê a barbearia toda; cada barbeiro vê só a própria agenda.</p>
      ${seats.map(s => `<button class="btn" data-seat="${s.id}">${E(s.name)} · ${s.role === 'owner' ? 'Dono' : 'Barbeiro'}</button>`).join('')}</div>`;
    $app.querySelectorAll('[data-seat]').forEach(b => b.onclick = async () => { await bbApi.rpc('bb_demo_enter', { p_staff: b.dataset.seat }); location.reload(); });
  }

  // ───────── navigation ─────────
  function go(v) {
    S.view = v; clearTimeout(S.pollT);
    document.querySelectorAll('#nav [data-v]').forEach(b => b.setAttribute('aria-current', b.dataset.v === v ? 'page' : 'false'));
    if (v === 'today') { S.day = today(); S.filter = 'all'; }
    ({ today: agenda, agenda, history: agenda, pending, hours, prices })[v]();
  }
  const poll = fn => { clearTimeout(S.pollT); S.pollT = setTimeout(() => { if (!S.busy && !document.querySelector('.modal')) fn(true); }, 20000); };
  const barbers = () => S.staff.filter(s => s.takes_bookings);
  const name = id => (S.staff.find(s => s.id === id) || {}).name || '—';
  const barberPicker = (allowAll) => S.me.role !== 'owner' ? '' :
    `<label>Profissional<select id="bsel">${allowAll ? `<option value="">Todos</option>` : ''}${barbers().map(b => `<option value="${b.id}" ${b.id === S.barber ? 'selected' : ''}>${E(b.name)}${b.active ? '' : ' (inativo)'}</option>`).join('')}</select></label>`;
  function bindBarber(fn) { const s = $('bsel'); if (s) s.onchange = () => { S.barber = s.value || null; fn(); }; }

  async function refreshPendingCount() {
    try { const r = await bbApi.get(`bb_bookings?select=id&status=eq.pending_whatsapp&hold_expires_at=gt.${encodeURIComponent(new Date().toISOString())}${S.barber ? '&barber_id=eq.' + S.barber : ''}`);
      $('npend').textContent = r.length; } catch (e) {}
  }

  // ───────── agenda (today / any day / history) ─────────
  async function agenda(silent) {
    const hist = S.view === 'history';
    const from = S.day, to = hist ? addDays(S.day, 7) : addDays(S.day, 1);
    if (!silent) $app.innerHTML = `<p class="mut">Carregando agenda…</p>`;
    let rows;
    const q = `bb_bookings?select=id,reference,status,barber_id,barber_name,service_name,price_cents,duration_minutes,during,customer_name,customer_phone,hold_expires_at,needs_attention,attention_note,cancelled_at,cancel_reason,rescheduled_to,rescheduled_from,source,version` +
      `&during=ov.${encodeURIComponent(`[${iso(from, '00:00')},${iso(to, '00:00')})`)}&order=during.asc${S.barber ? '&barber_id=eq.' + S.barber : ''}`;
    try { rows = await bbApi.get(q); }
    catch (e) {
      $app.innerHTML = head(hist) + `<div class="err">Não conseguimos carregar a agenda${e.network ? ' (sem conexão)' : ''}. Isso não quer dizer que o dia está vazio.</div><div><button class="btn" id="rt">Tentar de novo</button></div>`;
      bindHead(); $('rt').onclick = () => agenda(); return;
    }
    rows.forEach(r => { const m = r.during.match(/^[\[(]"?([^",]+)"?,"?([^",)\]]+)"?/); r.start = new Date(m[1].replace(' ', 'T').replace(/\+00$/, 'Z')); r.end = new Date(m[2].replace(' ', 'T').replace(/\+00$/, 'Z'));
      if (r.status === 'pending_whatsapp' && new Date(r.hold_expires_at) <= new Date()) r.status = 'expired'; });
    const groups = { all: rows, confirmed: rows.filter(r => r.status === 'confirmed'), pending: rows.filter(r => r.status === 'pending_whatsapp'),
      other: rows.filter(r => ['cancelled', 'rescheduled', 'expired', 'no_show', 'completed'].includes(r.status)) };
    const shown = groups[S.filter];
    $app.innerHTML = head(hist) + `
      <div class="bar"><span class="mut">Mostrando:</span>
        ${[['all', 'Todos'], ['confirmed', 'Confirmados'], ['pending', 'Aguardando'], ['other', 'Cancelados, remarcados e expirados']].map(([k, l]) =>
          `<button class="chip" data-f="${k}" aria-pressed="${S.filter === k}">${l} (${groups[k].length})</button>`).join('')}</div>
      <div id="list" style="display:flex;flex-direction:column;gap:10px">${shown.length ? shown.map(card).join('') :
        `<div class="card mut">Nenhum agendamento ${S.filter === 'all' ? '' : 'neste filtro '}${hist ? 'nestes 7 dias' : 'neste dia'}${S.barber ? ' para ' + E(name(S.barber)) : ''}. ${S.filter !== 'all' ? 'Toque em “Todos” para ver o resto.' : ''}</div>`}</div>`;
    bindHead();
    $app.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.filter = b.dataset.f; agenda(); });
    bindCards(rows, () => agenda());
    refreshPendingCount(); poll(agenda);
  }
  function head(hist) {
    const title = S.view === 'today' ? 'Horário de hoje' : hist ? 'Histórico' : 'Minha agenda';
    const sub = hist ? `${F.dayLong(iso(S.day, '12:00'))} até ${F.dayLong(iso(addDays(S.day, 6), '12:00'))}` : F.dayLong(iso(S.day, '12:00'));
    return `<div class="bar" style="justify-content:space-between;align-items:flex-end"><div><div class="mut">${sub} · horário de Brasília</div><h1>${title}</h1></div>
      <div class="bar"><button class="btn" id="block">Bloquear horário</button><button class="btn dark" id="manual">+ Agendamento manual</button></div></div>
      <div class="bar"><button class="btn sm" id="prev">← ${hist ? '7 dias' : 'Dia'} antes</button><input type="date" id="dpick" value="${S.day}"><button class="btn sm" id="next">${hist ? '7 dias' : 'Dia'} depois →</button>
        <button class="btn sm" id="tdy">Hoje</button>${barberPicker(true)}</div>`;
  }
  function bindHead() {
    const step = S.view === 'history' ? 7 : 1;
    $('prev').onclick = () => { S.day = addDays(S.day, -step); if (S.view === 'today') S.view = 'agenda'; go2(); };
    $('next').onclick = () => { S.day = addDays(S.day, step); if (S.view === 'today') S.view = 'agenda'; go2(); };
    $('tdy').onclick = () => { S.day = today(); go2(); };
    $('dpick').onchange = e => { S.day = e.target.value; if (S.view === 'today') S.view = 'agenda'; go2(); };
    $('manual').onclick = manualModal; $('block').onclick = blockModal;
    bindBarber(() => agenda());
    function go2() { document.querySelectorAll('#nav [data-v]').forEach(b => b.setAttribute('aria-current', b.dataset.v === S.view ? 'page' : 'false')); agenda(); }
  }
  function card(r) {
    const pend = r.status === 'pending_whatsapp', conf = r.status === 'confirmed', past = r.start <= new Date();
    return `<div class="card ${r.status} ${r.needs_attention && conf ? 'attn' : ''}" data-id="${r.id}">
      <div class="appt"><span class="t">${F.time(r.start)}–${F.time(r.end)}</span>
        <span class="info"><b>${E(r.customer_name)}</b><span class="mut">${E(r.service_name)} · ${r.duration_minutes} min · ${F.brl(r.price_cents)} · ${E(F.phone(r.customer_phone))}${S.barber ? '' : ' · ' + E(r.barber_name)} · ${E(r.reference)}${r.source === 'manual' ? ' · balcão' : ''}</span>
        ${r.needs_attention && conf ? `<span class="attn-note">Atenção: ${E(r.attention_note || 'fora do horário atual')}. Continua confirmado: remarque ou cancele se precisar.</span>` : ''}
        ${r.status === 'cancelled' ? `<span class="mut">Cancelado${r.cancel_reason ? ': ' + E(r.cancel_reason) : ''} · <button class="linkbtn" data-ev="${r.id}">quem e quando</button></span>` : ''}
        ${r.status === 'rescheduled' ? `<span class="mut">Mudou de horário · <button class="linkbtn" data-ev="${r.id}">ver para quando</button></span>` : ''}
        ${pend ? `<span class="mut">Expira às ${F.time(r.hold_expires_at)}</span>` : ''}</span>
        <span class="st ${r.status}">${STL[r.status]}${r.needs_attention && conf ? ' · atenção' : ''}</span></div>
      <div class="bar">
        ${pend ? `<button class="btn ok sm" data-act="confirmed">Recebi no WhatsApp, confirmar</button><button class="btn sm" data-act="cancelled">Recusar</button>` : ''}
        ${conf ? `<button class="btn sm" data-act="resched">Remarcar</button><button class="btn sm" data-act="cancelled">Cancelar</button>` : ''}
        ${conf && past ? `<button class="btn sm" data-act="completed">Atendido</button><button class="btn sm" data-act="no_show">Não veio</button>` : ''}
        <button class="linkbtn" data-ev="${r.id}">Histórico</button></div><div class="evs"></div></div>`;
  }
  function bindCards(rows, reload) {
    $app.querySelectorAll('[data-act]').forEach(b => b.onclick = async () => {
      const el = b.closest('[data-id]'), r = rows.find(x => x.id === el.dataset.id), act = b.dataset.act;
      if (act === 'resched') return reschedModal(r, reload);
      let reason = null;
      if (act === 'cancelled') { reason = prompt(r.status === 'pending_whatsapp' ? 'Motivo da recusa (opcional):' : 'Motivo do cancelamento (opcional):') ; if (reason === null) return; }
      b.disabled = true; S.busy = true;
      try {
        const res = await bbApi.rpc('bb_transition', { p_booking: r.id, p_to: act, p_expected_version: r.version, p_reason: reason || null });
        S.busy = false;
        if (res.status === 'ok') return reload();
        const why = { expired: 'O prazo deste pedido acabou antes da confirmação. O horário voltou a ficar livre.',
          stale: 'Outra pessoa mudou este agendamento enquanto esta tela estava aberta. Atualizamos para você.',
          invalid_transition: 'Este agendamento já mudou de situação. Atualizamos para você.' }[res.status] || 'Não foi possível.';
        toast(why, 'warn'); reload();
      } catch (e) { S.busy = false; b.disabled = false; toast(e.network ? 'Sem conexão. Nada foi alterado; tente de novo.' : 'Erro: ' + e.message, 'err'); }
    });
    $app.querySelectorAll('[data-ev]').forEach(b => b.onclick = async () => {
      const box = b.closest('[data-id]').querySelector('.evs');
      try { const ev = await bbApi.get(`bb_booking_events?select=at,actor_kind,actor_staff,from_status,to_status,note&booking_id=eq.${b.dataset.ev}&order=at`);
        box.innerHTML = ev.map(e => `<div class="ev">${F.day(e.at)} ${F.time(e.at)} · ${E(e.actor_staff ? name(e.actor_staff) : { customer: 'cliente', system: 'sistema', webhook: 'WhatsApp oficial', staff: 'equipe' }[e.actor_kind])}: ${E(STL[e.to_status] || e.to_status || '')}${e.note ? ' — ' + E(e.note) : ''}</div>`).join('') || '<div class="ev">Sem eventos.</div>';
      } catch (e) { box.innerHTML = '<div class="err">Não carregou o histórico.</div>'; }
    });
  }
  function toast(msg, kind) { const d = document.createElement('div'); d.className = kind || 'okmsg'; d.textContent = msg; $app.prepend(d); setTimeout(() => d.remove(), 7000); }

  // ───────── WhatsApp requests ─────────
  async function pending(silent) {
    if (!silent) $app.innerHTML = `<p class="mut">Carregando pedidos…</p>`;
    let rows;
    try { rows = await bbApi.get(`bb_bookings?select=id,reference,status,barber_id,barber_name,service_name,price_cents,duration_minutes,during,customer_name,customer_phone,hold_expires_at,version&status=eq.pending_whatsapp&hold_expires_at=gt.${encodeURIComponent(new Date().toISOString())}&order=hold_expires_at${S.barber ? '&barber_id=eq.' + S.barber : ''}`); }
    catch (e) { $app.innerHTML = `<h1>Pedidos pelo WhatsApp</h1><div class="err">Não conseguimos carregar os pedidos.</div><div><button class="btn" id="rt">Tentar de novo</button></div>`; $('rt').onclick = () => pending(); return; }
    rows.forEach(r => { const m = r.during.match(/^[\[(]"?([^",]+)"?,"?([^",)\]]+)"?/); r.start = new Date(m[1].replace(' ', 'T').replace(/\+00$/, 'Z')); r.end = new Date(m[2].replace(' ', 'T').replace(/\+00$/, 'Z')); });
    $('npend').textContent = rows.length;
    $app.innerHTML = `<div class="bar" style="justify-content:space-between;align-items:flex-end"><h1>Pedidos pelo WhatsApp</h1>${barberPicker(true)}</div>
      <div class="warn">Abra o WhatsApp da barbearia, ache a mensagem com o código do pedido e só então toque em <b>Recebi no WhatsApp, confirmar</b>. Abrir o link do WhatsApp não prova que o cliente mandou a mensagem.</div>
      <div style="display:flex;flex-direction:column;gap:10px">${rows.length ? rows.map(r => `<div class="card pending_whatsapp" data-id="${r.id}">
        <div class="bar" style="justify-content:space-between"><strong style="font-size:18px;letter-spacing:.08em;color:#7A5A16">${E(r.reference)}</strong><span class="mut">expira às ${F.time(r.hold_expires_at)}</span></div>
        <span>${E(r.customer_name)} · ${E(F.phone(r.customer_phone))} <span class="mut">(número ainda não verificado)</span></span>
        <span class="mut">${F.day(r.start)} · ${F.time(r.start)}–${F.time(r.end)} · ${E(r.service_name)} · ${F.brl(r.price_cents)} · ${E(r.barber_name)}</span>
        <div class="bar"><button class="btn ok sm" data-act="confirmed">Recebi no WhatsApp, confirmar</button><button class="btn sm" data-act="cancelled">Recusar</button></div><div class="evs"></div></div>`).join('')
        : `<div class="card mut">Nenhum pedido aguardando agora.</div>`}</div>`;
    bindBarber(() => pending()); bindCards(rows, () => pending()); poll(pending);
  }

  // ───────── modals: manual booking, block, reschedule ─────────
  function modal(html) { const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="card" role="dialog" aria-modal="true">${html}</div>`; document.body.append(m); m.onclick = e => { if (e.target === m) m.remove(); }; return m; }
  function manualModal() {
    const bid = S.barber || (barbers()[0] || {}).id;
    const m = modal(`<h2>Agendamento manual</h2><p class="mut">Para quem pediu no balcão ou por telefone. Entra já confirmado e usa a mesma trava contra horário duplicado.</p>
      <div class="bar">${S.me.role === 'owner' ? `<label>Profissional<select id="mb">${barbers().filter(b => b.active).map(b => `<option value="${b.id}" ${b.id === bid ? 'selected' : ''}>${E(b.name)}</option>`).join('')}</select></label>` : ''}
        <label>Serviço<select id="ms">${S.services.filter(s => s.active).map(s => `<option value="${s.id}">${E(s.name)}</option>`).join('')}</select></label>
        <label>Dia<input type="date" id="md" value="${S.day}"></label></div>
      <label>Horário<select id="mt"><option>Carregando…</option></select></label>
      <div class="bar"><label style="flex:1">Nome do cliente<input id="mn"></label><label style="flex:1">WhatsApp<input id="mp" inputmode="tel" placeholder="(11) 98765-4321"></label></div>
      <div id="mm"></div><div class="bar"><button class="btn dark" id="mok">Agendar</button><button class="btn" id="mx">Fechar</button></div>`);
    const key = bbUuid();
    const barber = () => ($('mb') || {}).value || bid;
    async function slots() {
      $('mt').innerHTML = '<option>Carregando…</option>';
      try { const s = await bbApi.rpc('bb_available_slots', { p_shop: BB.shop, p_service: $('ms').value, p_day: $('md').value, p_barber: barber() });
        $('mt').innerHTML = s.length ? s.map(x => `<option value="${x.offering_id}|${x.start_at}">${F.time(x.start_at)}–${F.time(x.end_at)} · ${F.brl(x.price_cents)}</option>`).join('') : '<option value="">Sem horário livre</option>';
      } catch (e) { $('mt').innerHTML = '<option value="">Erro ao buscar; troque o dia para tentar de novo</option>'; }
    }
    ['ms', 'md', 'mb'].forEach(id => $(id) && ($(id).onchange = slots)); slots();
    $('mx').onclick = () => m.remove();
    $('mok').onclick = async () => {
      const [off, start] = ($('mt').value || '').split('|'); if (!off) return;
      $('mok').disabled = true;
      try { const r = await bbApi.rpc('bb_manual_booking', { p_offering: off, p_start: start, p_name: $('mn').value, p_phone: $('mp').value, p_idempotency_key: key });
        if (r.status === 'created' || r.status === 'existing') { m.remove(); toast(`Agendado: ${r.booking.reference}`); return agenda(); }
        $('mm').innerHTML = `<div class="err">${{ slot_unavailable: 'Esse horário acabou de ser ocupado. Escolha outro.', invalid: 'Confira nome e WhatsApp (celular com DDD).' }[r.status] || r.status}</div>`;
        if (r.status === 'slot_unavailable') slots();
      } catch (e) { $('mm').innerHTML = `<div class="err">Falhou (${E(e.message)}). Tocar de novo não duplica.</div>`; }
      $('mok').disabled = false;
    };
  }
  function blockModal() {
    const m = modal(`<h2>Bloquear horário</h2><p class="mut">Tira esse intervalo da agenda para novos pedidos.</p>
      <div class="bar">${S.me.role === 'owner' ? `<label>Profissional<select id="kb">${barbers().map(b => `<option value="${b.id}" ${b.id === S.barber ? 'selected' : ''}>${E(b.name)}</option>`).join('')}</select></label>` : ''}
      <label>Dia<input type="date" id="kd" value="${S.day}"></label><label>Das<input type="time" id="ks" value="12:30" step="300"></label><label>Até<input type="time" id="ke" value="13:30" step="300"></label></div>
      <label>Motivo<input id="kr" placeholder="dentista, curso…"></label><div id="km"></div>
      <div class="bar"><button class="btn dark" id="kok">Bloquear</button><button class="btn" id="kx">Fechar</button></div>`);
    $('kx').onclick = () => m.remove();
    let ack = null;
    $('kok').onclick = async () => {
      const b = ($('kb') || {}).value || S.barber;
      const r = await bbApi.rpc('bb_add_block', { p_barber: b, p_start: iso($('kd').value, $('ks').value), p_end: iso($('kd').value, $('ke').value), p_reason: $('kr').value, p_ack: ack });
      if (r.status === 'saved') { m.remove(); toast('Horário bloqueado.' + (r.impacts.length ? ` ${r.impacts.length} agendamento(s) marcados para revisão.` : '')); return go(S.view); }
      if (r.status === 'preview') { ack = r.impacts.map(i => i.id); $('km').innerHTML = impactHtml(r.impacts); $('kok').textContent = 'Bloquear mesmo assim'; return; }
      $('km').innerHTML = `<div class="err">Confira o horário (início antes do fim).</div>`;
    };
  }
  function reschedModal(r, reload) {
    const m = modal(`<h2>Remarcar ${E(r.customer_name)}</h2><p class="mut">Hoje: ${F.day(r.start)} ${F.time(r.start)}. O horário antigo só sai da agenda se o novo for garantido.</p>
      <div class="bar">${S.me.role === 'owner' ? `<label>Profissional<select id="rb">${barbers().filter(b => b.active).map(b => `<option value="${b.id}" ${b.id === r.barber_id ? 'selected' : ''}>${E(b.name)}</option>`).join('')}</select></label>` : ''}
      <label>Dia<input type="date" id="rd" value="${F.ymd(r.start)}"></label><label>Novo horário<select id="rt"></select></label></div>
      <div id="rm"></div><div class="bar"><button class="btn dark" id="rok">Remarcar</button><button class="btn" id="rx">Fechar</button></div>`);
    const svc = (S.services.find(s => s.name === r.service_name) || {}).id;
    const bar = () => ($('rb') || {}).value || r.barber_id;
    async function slots() {
      try { const s = await bbApi.rpc('bb_available_slots', { p_shop: BB.shop, p_service: svc, p_day: $('rd').value, p_barber: bar() });
        $('rt').innerHTML = s.length ? s.map(x => `<option value="${x.start_at}">${F.time(x.start_at)}–${F.time(x.end_at)}</option>`).join('') : '<option value="">Sem horário livre</option>';
      } catch (e) { $('rt').innerHTML = '<option value="">Erro ao buscar</option>'; }
    }
    ['rd', 'rb'].forEach(id => $(id) && ($(id).onchange = slots)); slots();
    $('rx').onclick = () => m.remove();
    $('rok').onclick = async () => {
      if (!$('rt').value) return;
      const res = await bbApi.rpc('bb_reschedule', { p_booking: r.id, p_new_start: $('rt').value, p_new_barber: bar(), p_expected_version: r.version });
      if (res.status === 'ok') { m.remove(); toast(`Remarcado para ${F.day(res.booking.start_at)} ${F.time(res.booking.start_at)} (${res.booking.reference}).`); return reload(); }
      $('rm').innerHTML = `<div class="err">${{ slot_unavailable: 'Esse horário foi ocupado. O agendamento original continua valendo.', stale: 'Outra pessoa mudou este agendamento. Feche e confira.', invalid_transition: 'Este agendamento não está mais confirmado.' }[res.status] || res.status}</div>`;
      slots();
    };
  }
  function impactHtml(list) {
    return `<div class="warn"><b>Antes de salvar: ${list.length} horário(s) ficam fora.</b> Nada é cancelado: continuam valendo e ficam marcados para você resolver.
      ${list.map(i => `<div style="margin-top:6px">• ${F.day(i.start_at)} ${F.time(i.start_at)} · ${E(i.reference)} · ${E(i.service_name)} · <b>${i.status === 'confirmed' ? 'Confirmado' : 'Aguardando WhatsApp (ainda pode ser confirmado até expirar)'}</b></div>`).join('')}</div>`;
  }

  // ───────── hours ─────────
  async function hours() {
    if (!S.barber) S.barber = (barbers()[0] || {}).id;
    $app.innerHTML = `<p class="mut">Carregando horários…</p>`;
    let wk, ov, dp, bl;
    try { [wk, ov, dp, bl] = await Promise.all([
      bbApi.get(`bb_weekly_periods?select=weekday,start_min,end_min&barber_id=eq.${S.barber}&order=start_min`),
      bbApi.get(`bb_date_overrides?select=day&barber_id=eq.${S.barber}&day=gte.${today()}&order=day`),
      bbApi.get(`bb_date_periods?select=day,start_min,end_min&barber_id=eq.${S.barber}&day=gte.${today()}&order=start_min`),
      bbApi.get(`bb_blocks?select=id,during,reason&barber_id=eq.${S.barber}&removed_at=is.null&during=ov.${encodeURIComponent(`[${new Date().toISOString()},infinity)`)}`)]); }
    catch (e) { $app.innerHTML = `<h1>Meus horários</h1><div class="err">Não conseguimos carregar os horários.</div><div><button class="btn" id="rt">Tentar de novo</button></div>`; $('rt').onclick = hours; return; }
    const hm = m => bbHm(m);
    const per = (s, e) => `<span class="per"><input type="time" step="300" value="${hm(s)}" aria-label="início"> às <input type="time" step="300" value="${hm(e)}" aria-label="fim"><button class="x" aria-label="remover período">×</button></span>`;
    $app.innerHTML = `<div class="bar" style="justify-content:space-between;align-items:flex-end"><div><h1>Meus horários</h1><div class="mut">${E(name(S.barber))} · horário de Brasília · novos horários abrem de 15 em 15 min</div></div>${barberPicker(false)}</div>
      <div class="grid"><div class="card"><h2>Semana</h2>${[1, 2, 3, 4, 5, 6, 0].map(d => `<div class="dayrow" data-wd="${d}"><strong>${WD[d]}</strong>
          <span class="pers" style="display:flex;flex-wrap:wrap;gap:8px">${wk.filter(w => w.weekday === d).map(w => per(w.start_min, w.end_min)).join('') || '<span class="mut none">Não atende</span>'}</span>
          <button class="linkbtn add">+ Adicionar período</button><button class="btn sm save" style="margin-left:auto">Salvar ${WD[d].toLowerCase()}</button></div>`).join('')}</div>
        <div style="display:flex;flex-direction:column;gap:16px"><div class="card"><h2>Mudar só um dia</h2><p class="mut">Vale só para a data. Depois a semana normal volta.</p>
          <div class="bar"><label>Data<input type="date" id="od" value="${addDays(today(), 1)}"></label></div>
          <div class="dayrow" id="orow" style="border:0"><span class="pers" style="display:flex;flex-wrap:wrap;gap:8px">${per(600, 780)}</span><button class="linkbtn add">+ Adicionar período</button></div>
          <div class="bar"><button class="btn dark" id="osave">Salvar este dia</button><button class="btn" id="ooff">Marcar folga</button><button class="btn" id="oreset">Voltar ao normal</button></div>
          ${ov.length ? `<div class="mut">Dias já mudados:</div>` + ov.map(o => { const ps = dp.filter(p => p.day === o.day); return `<div>• <b>${F.day(iso(o.day, '12:00'))}</b> · ${ps.length ? ps.map(p => hm(p.start_min) + '–' + hm(p.end_min)).join(', ') : 'folga'}</div>`; }).join('') : ''}</div>
        <div class="card"><h2>Bloqueios</h2>${bl.length ? bl.map(b => { const m = b.during.match(/^[\[(]"?([^",]+)"?,"?([^",)\]]+)"?/); const s = new Date(m[1].replace(' ', 'T').replace(/\+00$/, 'Z')), e = new Date(m[2].replace(' ', 'T').replace(/\+00$/, 'Z'));
            return `<div class="bar" style="justify-content:space-between">${F.day(s)} ${F.time(s)}–${F.time(e)} · ${E(b.reason || '')}<button class="btn sm" data-unblock="${b.id}">Remover</button></div>`; }).join('') : '<span class="mut">Nenhum bloqueio.</span>'}
          <div><button class="btn" id="nb">Bloquear horário</button></div></div></div></div><div id="hmsg"></div>`;
    bindBarber(hours);
    $app.querySelectorAll('.add').forEach(b => b.onclick = () => { const p = b.parentNode.querySelector('.pers'); const n = p.querySelector('.none'); if (n) n.remove(); p.insertAdjacentHTML('beforeend', per(900, 1140)); bindX(); });
    const bindX = () => $app.querySelectorAll('.x').forEach(x => x.onclick = () => x.parentNode.remove()); bindX();
    const read = row => [...row.querySelectorAll('.per')].map(p => { const [a, z] = p.querySelectorAll('input'); return { start: a.value, end: z.value }; });
    $app.querySelectorAll('[data-wd] .save').forEach(b => b.onclick = () => { const row = b.closest('[data-wd]');
      saveSched('bb_save_weekly', { p_barber: S.barber, p_weekday: +row.dataset.wd, p_periods: read(row) }, `${WD[row.dataset.wd]} salvo.`); });
    $('osave').onclick = () => saveSched('bb_save_date', { p_barber: S.barber, p_day: $('od').value, p_periods: read($('orow')) }, 'Dia salvo.');
    $('ooff').onclick = () => saveSched('bb_save_date', { p_barber: S.barber, p_day: $('od').value, p_periods: [] }, 'Folga marcada.');
    $('oreset').onclick = () => saveSched('bb_save_date', { p_barber: S.barber, p_day: $('od').value, p_periods: null }, 'O dia voltou ao horário da semana.');
    $('nb').onclick = blockModal;
    $app.querySelectorAll('[data-unblock]').forEach(b => b.onclick = async () => { await bbApi.rpc('bb_remove_block', { p_block: b.dataset.unblock }); hours(); });
  }
  async function saveSched(fn, body, okMsg) {
    let r;
    try { r = await bbApi.rpc(fn, { ...body, p_ack: null }); } catch (e) { return toast('Não salvou: ' + e.message, 'err'); }
    if (r.status === 'invalid') return toast({ overlapping_periods: 'Há períodos que se sobrepõem.', reversed_or_empty_period: 'Um período termina antes de começar.', invalid_time: 'Use horários de 5 em 5 minutos.' }[r.reason] || 'Horário inválido.', 'err');
    if (r.status === 'saved') { toast(okMsg); return hours(); }
    if (r.status === 'preview') {
      const m = modal(`<h2>Antes de salvar</h2>${impactHtml(r.impacts)}<div class="bar"><button class="btn" id="ib">Voltar e revisar</button><button class="btn dark" id="is">Salvar novo horário</button></div>`);
      $('ib').onclick = () => m.remove();
      $('is').onclick = async () => {
        const r2 = await bbApi.rpc(fn, { ...body, p_ack: r.impacts.map(i => i.id) });
        m.remove();
        if (r2.status === 'saved') { toast(`${okMsg} ${r2.impacts.length} agendamento(s) ficaram marcados com “atenção” na agenda.`); return hours(); }
        if (r2.status === 'preview') return toast('Chegou um pedido novo nesse intervalo enquanto você revisava. Confira de novo.', 'warn') || saveSched(fn, body, okMsg);
      };
    }
  }
  window.bbHm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

  // ───────── prices ─────────
  async function prices() {
    if (!S.barber) S.barber = (barbers()[0] || {}).id;
    try { S.offerings = await bbApi.get('bb_offerings?select=id,barber_id,service_id,price_cents,duration_minutes,active,version'); }
    catch (e) { $app.innerHTML = `<div class="err">Não carregou os preços.</div>`; return; }
    const mine = S.offerings.filter(o => o.barber_id === S.barber);
    $app.innerHTML = `<div class="bar" style="justify-content:space-between;align-items:flex-end"><div><h1>Serviços e preços</h1><div class="mut">${E(name(S.barber))} · mudar aqui não altera agendamentos já feitos</div></div>${barberPicker(false)}</div>
      <div class="card">${S.services.map(s => { const o = mine.find(x => x.service_id === s.id) || { price_cents: 4000, duration_minutes: 30, active: false };
        return `<div class="dayrow" data-svc="${s.id}"><strong style="width:140px">${E(s.name)}${s.active ? '' : ' <span class="mut">(arquivado)</span>'}</strong>
          <label>Preço (R$)<input type="number" min="1" step="0.01" class="pr" value="${(o.price_cents / 100).toFixed(2)}" style="width:110px"></label>
          <label>Duração (min)<input type="number" min="5" step="5" class="du" value="${o.duration_minutes}" style="width:90px"></label>
          <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" class="ac" ${o.active ? 'checked' : ''} style="min-height:auto"> Oferece</label>
          <button class="btn sm" style="margin-left:auto">Salvar</button></div>`; }).join('')}</div>`;
    bindBarber(prices);
    $app.querySelectorAll('[data-svc] button').forEach(b => b.onclick = async () => { const row = b.closest('[data-svc]');
      const r = await bbApi.rpc('bb_save_offering', { p_barber: S.barber, p_service: row.dataset.svc, p_price_cents: Math.round(parseFloat(row.querySelector('.pr').value) * 100),
        p_duration_minutes: +row.querySelector('.du').value, p_active: row.querySelector('.ac').checked });
      toast(r.status === 'ok' ? 'Salvo. Quem estiver vendo o preço antigo vai precisar confirmar o novo antes de pedir.' : 'Confira preço e duração.', r.status === 'ok' ? 'okmsg' : 'err'); });
  }

  boot();
})();
