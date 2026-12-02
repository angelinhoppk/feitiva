// Demonstração da Feitiva: banco falso no navegador.
// Responde no lugar do Supabase. Nada sai deste navegador; os dados ficam no localStorage.
(() => {
  const HOST = 'psidemo.invalid';
  const KEY = 'psidemo_db_v1';
  const TZ = -3; // America/Sao_Paulo (sem horário de verão)
  const USER = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'helena@exemplo.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));
  const now = () => new Date().toISOString();
  const pad = n => String(n).padStart(2, '0');
  // data/hora local de São Paulo -> ISO UTC
  const at = (dateStr, hhmm) => new Date(`${dateStr}T${hhmm}:00-03:00`).toISOString();
  const localParts = iso => { const d = new Date(new Date(iso).getTime() + TZ * 36e5); return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16), dow: d.getUTCDay() }; };
  const addDays = (dateStr, n) => { const d = new Date(dateStr + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const todayLocal = () => localParts(now()).date;
  const mondayOf = dateStr => { const d = new Date(dateStr + 'T12:00:00Z'); return addDays(dateStr, -((d.getUTCDay() + 6) % 7)); };

  // ---------------- dados de exemplo
  function seed() {
    const t = todayLocal(), mon = mondayOf(t), ts = now();
    const db = {
      practice_settings: [{ id: true, professional_name: 'Helena Duarte', legal_name: 'Helena Duarte', crp: 'CRP 00/00000', role_title: 'Psicóloga e Neuropsicóloga', city: 'São Paulo, SP', email: 'contato@exemplo.com', whatsapp: '+5500900000000', bio: 'Levo a sério sua história e o que você sente. A escuta é o ponto de partida.', approach: 'Psicologia Humanista', photo_path: null, timezone: 'America/Sao_Paulo', buffer_minutes: 10, daily_capacity: 6, min_notice_hours: 6, booking_horizon_days: 22, cancel_notice_hours: 6, slot_step_minutes: 30, reschedule_policy: 'O reagendamento é avaliado individualmente pela profissional.', updated_at: ts, pending_expiry_hours: 24 }],
      services: [
        { code: 'individual', name: 'Psicoterapia individual', description: 'Sessões semanais para adultos.', duration_minutes: 50, price_cents: 18000, allowed_on_saturday: false, public_booking: true, default_platform: 'google_meet', active: true, sort: 1 },
        { code: 'couples', name: 'Psicoterapia de casal', description: 'Sessões com o casal.', duration_minutes: 80, price_cents: 26000, allowed_on_saturday: true, public_booking: true, default_platform: 'google_meet', active: true, sort: 2 },
        { code: 'assessment', name: 'Avaliação neuropsicológica', description: 'Testes e laudo ao final.', duration_minutes: 60, price_cents: 30000, allowed_on_saturday: true, public_booking: false, default_platform: 'google_meet', active: true, sort: 3 }
      ],
      working_hours: [0, 1, 2, 3, 4, 5, 6].map(w => ({ weekday: w, enabled: w >= 1 && w <= 6 })),
      work_periods: [],
      blocked_periods: [{ id: uuid(), kind: 'vacation', starts_at: at(addDays(mon, 28), '00:00'), ends_at: at(addDays(mon, 32), '23:59'), reason: 'Férias', created_by: USER.id, created_at: ts }],
      staff: [{ user_id: USER.id, role: 'admin', created_at: ts }],
      patients: [], appointments: [], appointment_events: [], payments: [], notifications: [], session_reports: [], session_report_versions: [],
      notification_templates: [
        { code: 'booking_confirmed', channel: 'whatsapp', title: 'Confirmação', active: true, body: 'Olá, {nome}! Seu atendimento de {servico} está confirmado para {data} às {hora}, online. Link da sessão: {link}', updated_at: ts },
        { code: 'booking_received', channel: 'whatsapp', title: 'Solicitação recebida', active: true, body: 'Olá, {nome}! Recebi sua solicitação de {servico} para {data} às {hora}. Em breve confirmo com você. — Helena Duarte, Psicóloga', updated_at: ts },
        { code: 'canceled', channel: 'whatsapp', title: 'Cancelamento', active: true, body: 'Olá, {nome}. Seu atendimento de {data} às {hora} foi cancelado. Se quiser, podemos combinar um novo horário.', updated_at: ts },
        { code: 'payment_request', channel: 'whatsapp', title: 'Cobrança', active: true, body: 'Olá, {nome}! Segue o valor do seu atendimento de {servico} em {data} às {hora}: {valor}. Podemos combinar a forma de pagamento por aqui.', updated_at: ts },
        { code: 'reminder_24h', channel: 'whatsapp', title: 'Lembrete', active: true, body: 'Olá, {nome}! Passando para lembrar do nosso atendimento amanhã, {data} às {hora}. Link: {link}', updated_at: ts },
        { code: 'rescheduled', channel: 'whatsapp', title: 'Reagendamento', active: true, body: 'Olá, {nome}! Seu atendimento de {servico} foi reagendado para {data} às {hora}. Link da sessão: {link}', updated_at: ts }
      ]
    };
    for (let w = 1; w <= 5; w++) { db.work_periods.push({ id: uuid(), weekday: w, start_time: '08:00:00', end_time: '12:00:00' }, { id: uuid(), weekday: w, start_time: '14:00:00', end_time: '20:00:00' }); }
    db.work_periods.push({ id: uuid(), weekday: 6, start_time: '08:00:00', end_time: '12:00:00' });

    const names = ['Ana Beatriz Souza', 'Bruno Carvalho', 'Carla Mendes', 'Daniel Rocha', 'Eduarda Lima', 'Felipe Andrade', 'Gabriela Nunes', 'Henrique Prado', 'Isabela Torres', 'João Pedro Alves', 'Larissa Gomes', 'Marcos Vieira'];
    names.forEach((n, i) => db.patients.push({ id: uuid(), full_name: n, email: n.split(' ')[0].toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@exemplo.com', phone: '+55009000001' + pad(i + 1), birth_date: `${1975 + i * 2}-0${(i % 9) + 1}-1${i % 9}`, preferred_contact: 'whatsapp', status: i === 11 ? 'inactive' : 'active', admin_notes: null, consent_at: ts, consent_version: 'v1', created_at: at(addDays(t, -40 - i * 9), '10:00'), updated_at: ts, cpf: null }));
    const P = db.patients;
    // [paciente, serviço, dia relativo à segunda desta semana, hora]
    const plan = [
      [0, 'individual', -7, '09:00'], [1, 'individual', -7, '14:00'], [2, 'couples', -6, '10:00'], [3, 'individual', -6, '19:00'], [4, 'assessment', -5, '08:00'], [5, 'individual', -5, '15:00'], [6, 'individual', -4, '18:00'], [7, 'individual', -3, '09:00'],
      [0, 'individual', 0, '09:00'], [1, 'individual', 0, '14:00'], [2, 'couples', 1, '10:00'], [3, 'individual', 1, '19:00'], [4, 'assessment', 2, '08:00'], [5, 'individual', 2, '15:00'], [6, 'individual', 3, '18:00'], [7, 'individual', 4, '09:00'], [8, 'individual', 4, '16:00'],
      [0, 'individual', 7, '09:00'], [1, 'individual', 7, '14:00'], [2, 'couples', 8, '10:00'], [4, 'assessment', 9, '08:00'], [9, 'individual', 10, '11:00']
    ];
    const reports = ['Relatou melhora no sono. Seguimos com o registro de pensamentos.', 'Sessão focada em limites no trabalho. Combinamos uma tarefa para a semana.', 'Aplicação de testes de atenção e memória. Paciente colaborativo.', 'Trouxe a conversa com a família. Retomar na próxima sessão.'];
    plan.forEach(([pi, code, day, hhmm], k) => {
      const svc = db.services.find(s => s.code === code), start = at(addDays(mon, day), hhmm);
      const past = new Date(start) < new Date();
      const status = past ? (k === 3 ? 'no_show' : 'completed') : 'confirmed';
      const paid = past && status === 'completed' && k % 3 !== 1;
      const a = { id: uuid(), patient_id: P[pi].id, service_code: code, assessment_id: null, plan_id: null, starts_at: start, ends_at: new Date(new Date(start).getTime() + svc.duration_minutes * 6e4).toISOString(), buffer_minutes: 10, status, source: 'admin', modality: 'online', meeting_platform: 'google_meet', meeting_url: 'https://meet.google.com/abc-demo-' + pad(k), price_cents: svc.price_cents, payment_method: paid ? ['pix', 'debit', 'credit_link'][k % 3] : null, payment_status: paid ? 'paid' : 'pending', admin_notes: null, status_reason: null, gcal_event_id: null, gcal_synced_at: null, created_at: at(addDays(mon, day - 7), '10:00'), updated_at: ts };
      db.appointments.push(a);
      db.appointment_events.push({ id: db.appointment_events.length + 1, appointment_id: a.id, actor_id: USER.id, action: 'created', from_status: null, to_status: 'confirmed', starts_at: start, note: null, created_at: a.created_at });
      if (status !== 'confirmed') db.appointment_events.push({ id: db.appointment_events.length + 1, appointment_id: a.id, actor_id: USER.id, action: 'status', from_status: 'confirmed', to_status: status, starts_at: start, note: null, created_at: start });
      if (paid) db.payments.push({ id: uuid(), appointment_id: a.id, patient_id: a.patient_id, assessment_id: null, plan_id: null, amount_cents: a.price_cents, method: a.payment_method, status: 'paid', paid_at: a.ends_at, note: null, created_by: USER.id, created_at: a.ends_at });
      if (status === 'completed' && k % 2 === 0) db.session_reports.push({ id: uuid(), patient_id: a.patient_id, appointment_id: a.id, session_date: localParts(start).date, title: 'Sessão ' + localParts(start).date.split('-').reverse().slice(0, 2).join('/'), content: reports[k % reports.length], author_id: USER.id, created_at: a.ends_at, updated_at: a.ends_at });
    });
    // dois pedidos vindos do site, esperando confirmação
    [[10, 'individual', 8, '17:00'], [11, 'couples', 11, '10:00']].forEach(([pi, code, day, hhmm]) => {
      const p = P[pi]; p.status = 'active';
      const svc = db.services.find(s => s.code === code), start = at(addDays(mon, day), hhmm);
      const a = { id: uuid(), patient_id: p.id, service_code: code, assessment_id: null, plan_id: null, starts_at: start, ends_at: new Date(new Date(start).getTime() + svc.duration_minutes * 6e4).toISOString(), buffer_minutes: 10, status: 'pending', source: 'public', modality: 'online', meeting_platform: 'google_meet', meeting_url: null, price_cents: svc.price_cents, payment_method: null, payment_status: 'pending', admin_notes: null, status_reason: null, gcal_event_id: null, gcal_synced_at: null, created_at: ts, updated_at: ts };
      db.appointments.push(a);
      db.appointment_events.push({ id: db.appointment_events.length + 1, appointment_id: a.id, actor_id: null, action: 'created_public', from_status: null, to_status: 'pending', starts_at: start, note: null, created_at: ts });
      db.notifications.push({ id: db.notifications.length + 1, kind: 'new_appointment', appointment_id: a.id, title: 'Nova solicitação pelo site', read_at: null, created_at: ts });
    });
    return db;
  }

  let db;
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  if (!db || !db.practice_settings) { db = seed(); }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} };
  persist();

  // ---------------- regras de agenda (iguais às do banco real)
  class PgErr extends Error { constructor(message, code = 'P0001', status = 400) { super(message); this.code = code; this.status = status; } }
  const svcOf = code => db.services.find(s => s.code === code && s.active);
  const settings = () => db.practice_settings[0];
  function validateSlot(service, startIso, duration, exclude, isPublic) {
    const s = settings(), svc = svcOf(service);
    if (!svc) throw new PgErr('SERVICE_INVALID: serviço indisponível');
    const dur = svc.duration_minutes ?? duration;
    if (!dur) throw new PgErr('DURATION_NOT_CONFIGURED: informe a duração');
    const start = new Date(startIso), end = new Date(start.getTime() + dur * 6e4);
    const L = localParts(start.toISOString()), LE = localParts(end.toISOString());
    if (isPublic && start < new Date()) throw new PgErr('IN_PAST: horário já passou');
    if (L.dow === 0) throw new PgErr('SUNDAY: não há atendimentos aos domingos');
    if (L.dow === 6 && !svc.allowed_on_saturday) throw new PgErr('SATURDAY_SERVICE: aos sábados apenas avaliação neuropsicológica e psicoterapia de casal');
    const wh = db.working_hours.find(w => w.weekday === L.dow);
    if (!wh || !wh.enabled) throw new PgErr('DAY_CLOSED: dia sem expediente configurado');
    const fits = LE.date === L.date && db.work_periods.some(p => p.weekday === L.dow && L.time >= p.start_time.slice(0, 5) && LE.time <= p.end_time.slice(0, 5));
    if (!fits) throw new PgErr('OUTSIDE_HOURS: fora dos períodos de atendimento');
    if (isPublic) {
      if (start < new Date(Date.now() + s.min_notice_hours * 36e5)) throw new PgErr(`NOTICE: agendamentos exigem ${s.min_notice_hours} horas de antecedência`);
      if (L.date > addDays(todayLocal(), s.booking_horizon_days)) throw new PgErr('HORIZON: data além da janela de agendamento');
    }
    if (db.blocked_periods.some(b => new Date(b.starts_at) < end && new Date(b.ends_at) > start)) throw new PgErr('BLOCKED: período bloqueado');
    const endBuf = new Date(end.getTime() + s.buffer_minutes * 6e4);
    const others = db.appointments.filter(a => a.status !== 'canceled' && a.id !== exclude);
    if (others.some(a => { const as = new Date(a.starts_at), ae = new Date(new Date(a.ends_at).getTime() + (a.buffer_minutes || 0) * 6e4); return as < endBuf && ae > start; })) throw new PgErr(`OVERLAP: horário indisponível (considerando o intervalo de ${s.buffer_minutes} min)`);
    if (others.filter(a => localParts(a.starts_at).date === L.date).length >= s.daily_capacity) throw new PgErr(`CAPACITY: limite de ${s.daily_capacity} atendimentos no dia atingido`);
    return end.toISOString();
  }
  const logEvent = (id, action, from, to, start, note, actor = USER.id) => db.appointment_events.push({ id: Math.max(0, ...db.appointment_events.map(e => e.id)) + 1, appointment_id: id, actor_id: actor, action, from_status: from, to_status: to, starts_at: start, note, created_at: now() });
  const notify = (kind, id, title) => db.notifications.push({ id: Math.max(0, ...db.notifications.map(n => n.id)) + 1, kind, appointment_id: id, title, read_at: null, created_at: now() });
  const appt = id => { const a = db.appointments.find(x => x.id === id); if (!a) throw new PgErr('NOT_FOUND'); return a; };

  const RPC = {
    get_available_slots({ p_service, p_date }) {
      const s = settings(), dow = new Date(p_date + 'T12:00:00Z').getUTCDay(), out = [];
      if (!db.working_hours.find(w => w.weekday === dow && w.enabled)) return out;
      for (const p of db.work_periods.filter(p => p.weekday === dow).sort((a, b) => a.start_time.localeCompare(b.start_time))) {
        let t = new Date(at(p_date, p.start_time.slice(0, 5))); const tEnd = new Date(at(p_date, p.end_time.slice(0, 5)));
        while (t < tEnd) { try { out.push({ starts_at: t.toISOString(), ends_at: validateSlot(p_service, t.toISOString(), null, null, true) }); } catch (e) { if (!(e instanceof PgErr)) throw e; } t = new Date(t.getTime() + s.slot_step_minutes * 6e4); }
      }
      return out;
    },
    admin_create_appointment(p) {
      const status = p.p_status || 'confirmed';
      if (!['pending', 'confirmed', 'completed'].includes(status)) throw new PgErr('STATUS_INVALID');
      if (status === 'completed' && new Date(p.p_starts_at) > new Date()) throw new PgErr('STATUS_INVALID: só é possível lançar como concluído um atendimento que já aconteceu');
      const svc = svcOf(p.p_service), end = validateSlot(p.p_service, p.p_starts_at, p.p_duration, null, false);
      const a = { id: uuid(), patient_id: p.p_patient, service_code: p.p_service, assessment_id: p.p_assessment || null, plan_id: p.p_plan || null, starts_at: new Date(p.p_starts_at).toISOString(), ends_at: end, buffer_minutes: settings().buffer_minutes, status, source: 'admin', modality: 'online', meeting_platform: p.p_platform || svc.default_platform, meeting_url: p.p_meeting_url || null, price_cents: p.p_price_cents ?? svc.price_cents, payment_method: p.p_payment_method || null, payment_status: p.p_payment_status || 'pending', admin_notes: p.p_notes || null, status_reason: null, gcal_event_id: null, gcal_synced_at: null, created_at: now(), updated_at: now() };
      db.appointments.push(a); logEvent(a.id, 'created', null, status, a.starts_at, null);
      return a.id;
    },
    admin_set_status({ p_id, p_status, p_reason }) {
      const a = appt(p_id);
      if (a.status === 'canceled') throw new PgErr('STATUS_INVALID: atendimento cancelado não pode ser alterado');
      if (!['confirmed', 'completed', 'canceled', 'no_show', 'pending'].includes(p_status)) throw new PgErr('STATUS_INVALID');
      if (['completed', 'no_show'].includes(p_status) && new Date(a.starts_at) > new Date()) throw new PgErr('STATUS_INVALID: atendimento ainda não aconteceu');
      const from = a.status; Object.assign(a, { status: p_status, status_reason: p_reason ?? a.status_reason, updated_at: now() });
      if (p_status === 'confirmed' && !a.meeting_url) a.meeting_url = 'https://meet.google.com/abc-demo-' + Math.floor(Math.random() * 900 + 100);
      logEvent(p_id, 'status', from, p_status, a.starts_at, p_reason || null);
      if (p_status === 'confirmed' || p_status === 'canceled') notify(p_status, p_id, p_status === 'confirmed' ? 'Atendimento confirmado' : 'Atendimento cancelado');
      return null;
    },
    admin_reschedule({ p_id, p_starts_at, p_note }) {
      const a = appt(p_id);
      if (!['pending', 'confirmed'].includes(a.status)) throw new PgErr('STATUS_INVALID: só é possível reagendar pendentes ou confirmados');
      const dur = (new Date(a.ends_at) - new Date(a.starts_at)) / 6e4; validateSlot(a.service_code, p_starts_at, dur, p_id, false);
      const old = localParts(a.starts_at);
      a.starts_at = new Date(p_starts_at).toISOString(); a.ends_at = new Date(new Date(p_starts_at).getTime() + dur * 6e4).toISOString(); a.updated_at = now();
      logEvent(p_id, 'rescheduled', a.status, a.status, a.starts_at, `De ${old.date.slice(8)}/${old.date.slice(5, 7)} ${old.time}` + (p_note ? ' · ' + p_note : ''));
      notify('rescheduled', p_id, 'Atendimento reagendado');
      return null;
    },
    admin_register_payment({ p_appointment, p_amount_cents, p_method, p_status = 'paid', p_note = null }) {
      const a = appt(p_appointment), id = uuid();
      db.payments.push({ id, appointment_id: a.id, patient_id: a.patient_id, assessment_id: a.assessment_id, plan_id: a.plan_id, amount_cents: p_amount_cents, method: p_method, status: p_status, paid_at: p_status === 'paid' ? now() : null, note: p_note, created_by: USER.id, created_at: now() });
      Object.assign(a, { payment_status: p_status, payment_method: p_method });
      logEvent(a.id, 'payment', null, null, null, p_status + ' · ' + p_method);
      return id;
    },
    admin_save_settings({ p_settings, p_services, p_days }) {
      const s = settings(), int = v => (v === '' || v == null ? null : parseInt(v, 10));
      Object.assign(s, { buffer_minutes: int(p_settings.buffer_minutes), daily_capacity: int(p_settings.daily_capacity), min_notice_hours: int(p_settings.min_notice_hours), booking_horizon_days: int(p_settings.booking_horizon_days), cancel_notice_hours: int(p_settings.cancel_notice_hours), slot_step_minutes: int(p_settings.slot_step_minutes), pending_expiry_hours: int(p_settings.pending_expiry_hours), reschedule_policy: p_settings.reschedule_policy, professional_name: p_settings.professional_name, crp: p_settings.crp, role_title: p_settings.role_title, email: p_settings.email, whatsapp: p_settings.whatsapp, bio: p_settings.bio, approach: p_settings.approach, updated_at: now() });
      for (const sv of p_services || []) { const t = db.services.find(x => x.code === sv.code); if (t) Object.assign(t, { name: sv.name, description: sv.description || null, duration_minutes: int(sv.duration_minutes), price_cents: int(sv.price_cents), allowed_on_saturday: !!sv.allowed_on_saturday, public_booking: !!sv.public_booking && sv.duration_minutes !== '', default_platform: sv.default_platform, active: !!sv.active }); }
      for (const d of p_days || []) {
        const wh = db.working_hours.find(w => w.weekday === d.weekday); if (wh) wh.enabled = !!d.enabled;
        db.work_periods = db.work_periods.filter(p => p.weekday !== d.weekday);
        if (d.enabled) { if (!(d.periods || []).length) throw new PgErr('PERIODS: dia ativo sem períodos'); for (const p of d.periods) { if (p.end_time <= p.start_time) throw new PgErr('PERIODS: o fim de cada período deve ser depois do início'); db.work_periods.push({ id: uuid(), weekday: d.weekday, start_time: p.start_time.length === 5 ? p.start_time + ':00' : p.start_time, end_time: p.end_time.length === 5 ? p.end_time + ':00' : p.end_time }); } }
      }
      return null;
    },
    report_index() {
      return db.patients.filter(p => p.status !== 'archived').map(p => { const rs = db.session_reports.filter(r => r.patient_id === p.id); return { patient_id: p.id, full_name: p.full_name, status: p.status, reports: rs.length, last_session: rs.map(r => r.session_date).sort().pop() || null }; }).sort((a, b) => a.full_name.localeCompare(b.full_name, 'pt-BR'));
    },
    log_whatsapp_opened({ p_appointment, p_template }) {
      const t = db.notification_templates.find(x => x.code === p_template); if (!t) throw new PgErr('TEMPLATE_INVALID: modelo inexistente');
      db.appointment_events.push({ id: Math.max(0, ...db.appointment_events.map(e => e.id)) + 1, appointment_id: p_appointment, actor_id: USER.id, action: 'whatsapp_opened', from_status: null, to_status: null, starts_at: null, note: t.title || t.code, created_at: now() });
      return null;
    }
  };

  // ---------------- mini PostgREST
  const DEFAULTS = {
    patients: () => ({ id: uuid(), email: null, birth_date: null, preferred_contact: 'whatsapp', status: 'active', admin_notes: null, consent_at: null, consent_version: null, created_at: now(), updated_at: now(), cpf: null }),
    blocked_periods: () => ({ id: uuid(), kind: 'block', reason: null, created_by: USER.id, created_at: now() }),
    session_reports: () => ({ id: uuid(), appointment_id: null, title: null, author_id: USER.id, created_at: now(), updated_at: now() }),
    notifications: () => ({ id: Math.max(0, ...db.notifications.map(n => n.id)) + 1, read_at: null, created_at: now() }),
    payments: () => ({ id: uuid(), status: 'paid', created_by: USER.id, created_at: now() })
  };
  const singular = t => t.replace(/s$/, '');
  const cmp = (a, b) => {
    if (a == null && b == null) return 0; if (a == null) return 1; if (b == null) return -1;
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'boolean') return (a === b) ? 0 : a ? 1 : -1;
    const sa = String(a), sb = String(b);
    if (/^\d{4}-\d\d-\d\dT/.test(sa) && /^\d{4}-\d\d-\d\dT/.test(sb)) return new Date(sa) - new Date(sb);
    return sa.localeCompare(sb, 'pt-BR');
  };
  const coerce = (v, sample) => typeof sample === 'number' ? Number(v) : typeof sample === 'boolean' ? v === 'true' : v;
  function splitTop(s) { const out = []; let depth = 0, cur = ''; for (const c of s) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += c; } if (cur.trim()) out.push(cur.trim()); return out; }
  function shape(table, row, select) {
    if (!select || select === '*') return { ...row };
    const parts = splitTop(select), out = {};
    let star = false;
    for (const p of parts) {
      const m = p.match(/^(?:(\w+):)?(\w+)\((.*)\)$/);
      if (!m) { if (p === '*') star = true; else out[p] = row[p]; continue; }
      const [, alias, rel, inner] = m, key = alias || rel;
      if (row[singular(rel) + '_id'] !== undefined) { const r = (db[rel] || []).find(x => x.id === row[singular(rel) + '_id']); out[key] = r ? shape(rel, r, inner) : null; }
      else { const kids = (db[rel] || []).filter(x => x[singular(table) + '_id'] === row.id); out[key] = inner.trim() === 'count' ? [{ count: kids.length }] : kids.map(k => shape(rel, k, inner)); }
    }
    return star ? { ...row, ...out } : out;
  }
  function filterRows(rows, params) {
    for (const [col, raw] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(col)) continue;
      const neg = raw.startsWith('not.'), expr = neg ? raw.slice(4) : raw;
      const i = expr.indexOf('.'), op = expr.slice(0, i), val = expr.slice(i + 1);
      const test = r => {
        const v = r[col];
        switch (op) {
          case 'eq': return String(v) === val;
          case 'neq': return String(v) !== val;
          case 'gt': return cmp(v, coerce(val, v)) > 0;
          case 'gte': return cmp(v, coerce(val, v)) >= 0;
          case 'lt': return cmp(v, coerce(val, v)) < 0;
          case 'lte': return cmp(v, coerce(val, v)) <= 0;
          case 'in': return val.replace(/^\(|\)$/g, '').split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(v));
          case 'is': return val === 'null' ? v == null : String(v) === val;
          case 'cs': return Array.isArray(v) && JSON.parse(val.replace(/^\{/, '[').replace(/\}$/, ']')).every(x => v.includes(x));
          default: return true;
        }
      };
      rows = rows.filter(r => neg ? !test(r) : test(r));
    }
    return rows;
  }
  function orderRows(rows, order) {
    if (!order) return rows;
    const keys = order.split(',').map(o => { const [c, dir, nulls] = o.split('.'); return { c, desc: dir === 'desc', nullsFirst: nulls === 'nullsfirst' }; });
    return rows.slice().sort((a, b) => { for (const k of keys) { const r = cmp(a[k.c], b[k.c]) * (k.desc ? -1 : 1); if (r) return r; } return 0; });
  }
  const json = (body, status = 200, headers = {}) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
  const errResp = e => json({ code: e.code || 'P0001', message: e.message, details: null, hint: null }, e.status || 400);

  function rest(table, method, url, headers, body) {
    if (!db[table]) throw new PgErr(`relation "${table}" does not exist`, '42P01', 404);
    const params = [...url.searchParams.entries()], select = url.searchParams.get('select');
    const accept = headers.get('accept') || '', prefer = headers.get('prefer') || '';
    const single = accept.includes('vnd.pgrst.object');
    const finish = rows => {
      if (single) { if (rows.length !== 1) throw new PgErr('JSON object requested, multiple (or no) rows returned', 'PGRST116', 406); return json(rows[0]); }
      return json(rows);
    };
    if (method === 'GET' || method === 'HEAD') {
      let rows = orderRows(filterRows(db[table], params), url.searchParams.get('order'));
      const total = rows.length, off = +url.searchParams.get('offset') || 0, lim = url.searchParams.get('limit');
      rows = rows.slice(off, lim ? off + +lim : undefined);
      const range = { 'Content-Range': total ? `${off}-${off + rows.length - 1}/${prefer.includes('count=') ? total : '*'}` : `*/${prefer.includes('count=') ? 0 : '*'}` };
      if (method === 'HEAD') return new Response(null, { status: 200, headers: range });
      const out = rows.map(r => shape(table, r, select));
      if (single) return finish(out);
      return json(out, 200, range);
    }
    if (method === 'POST') {
      const items = (Array.isArray(body) ? body : [body]).map(b => ({ ...(DEFAULTS[table] ? DEFAULTS[table]() : {}), ...b }));
      if (table === 'patients') for (const it of items) {
        if (!/^\+?[0-9]{10,14}$/.test(it.phone || '')) throw new PgErr('new row violates check constraint', '23514');
        if (db.patients.some(p => p.phone === it.phone)) throw new PgErr('duplicate key value violates unique constraint', '23505', 409);
      }
      if (table === 'blocked_periods') for (const it of items) if (new Date(it.ends_at) <= new Date(it.starts_at)) throw new PgErr('check constraint', '23514');
      db[table].push(...items); persist();
      if (!prefer.includes('return=representation')) return new Response(null, { status: 201 });
      return finish(items.map(r => shape(table, r, select)));
    }
    if (method === 'PATCH') {
      const rows = filterRows(db[table], params);
      for (const r of rows) {
        if (table === 'session_reports') { db.session_report_versions.push({ id: db.session_report_versions.length + 1, report_id: r.id, content: r.content, title: r.title, session_date: r.session_date, edited_by: USER.id, edited_at: now() }); body.updated_at = now(); }
        if (table === 'patients') { if (body.phone && db.patients.some(p => p.phone === body.phone && p.id !== r.id)) throw new PgErr('duplicate key value violates unique constraint', '23505', 409); body.updated_at = now(); }
        Object.assign(r, body);
      }
      persist();
      if (!prefer.includes('return=representation')) return new Response(null, { status: 204 });
      return finish(rows.map(r => shape(table, r, select)));
    }
    if (method === 'DELETE') {
      const rows = filterRows(db[table], params);
      db[table] = db[table].filter(r => !rows.includes(r)); persist();
      if (!prefer.includes('return=representation')) return new Response(null, { status: 204 });
      return finish(rows.map(r => shape(table, r, select)));
    }
    throw new PgErr('method not allowed', 'PGRST', 405);
  }

  // ---------------- autenticação: sempre logado como a profissional fictícia
  const b64 = o => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365;
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, role: 'authenticated', aud: 'authenticated', email: USER.email, exp, iat: exp - 1, session_id: 'demo' })}.demo`;
  const session = () => ({ access_token: token, token_type: 'bearer', expires_in: 31536000, expires_at: exp, refresh_token: 'demo-refresh', user: USER });
  try { localStorage.setItem('sb-psidemo-auth-token', JSON.stringify(session())); } catch (e) {}
  function auth(path, method) {
    if (path.endsWith('/token')) return json(session());
    if (path.endsWith('/user')) return json(USER);
    if (path.endsWith('/logout')) return new Response(null, { status: 204 });
    if (path.endsWith('/recover')) return json({});
    return json({});
  }

  // ---------------- intercepta a rede
  const realFetch = window.fetch.bind(window);
  async function handle(input, init = {}) {
    const req = input instanceof Request ? input : null;
    const url = new URL(req ? req.url : String(input), location.href);
    if (url.hostname !== HOST) return realFetch(input, init);
    const method = (init.method || (req && req.method) || 'GET').toUpperCase();
    const headers = new Headers(init.headers || (req && req.headers) || {});
    let body = init.body ?? (req && method !== 'GET' && method !== 'HEAD' ? await req.text() : undefined);
    if (typeof body === 'string' && body) { try { body = JSON.parse(body); } catch (e) {} }
    await new Promise(r => setTimeout(r, 60)); // parece rede de verdade
    try {
      const p = url.pathname;
      if (p.startsWith('/auth/v1')) return auth(p, method);
      if (p.startsWith('/rest/v1/rpc/')) {
        const fn = p.split('/').pop(); if (!RPC[fn]) throw new PgErr(`function ${fn} not found`, 'PGRST202', 404);
        const out = RPC[fn](body || {}); persist(); return json(out);
      }
      if (p.startsWith('/rest/v1/')) return rest(p.split('/')[3], method, url, headers, body);
      return json({});
    } catch (e) {
      if (e instanceof PgErr) return errResp(e);
      console.error('[demo]', e); return errResp(new PgErr('Erro na demonstração: ' + e.message, 'DEMO', 500));
    }
  }
  window.fetch = (input, init) => handle(input, init);

  // tempo real: sem servidor, o socket nunca conecta (o painel atualiza sozinho após cada ação)
  const RealWS = window.WebSocket;
  window.WebSocket = function (u, p) {
    if (String(u).includes(HOST)) { return { readyState: 0, send() {}, close() {}, addEventListener() {}, removeEventListener() {}, binaryType: 'arraybuffer' }; }
    return new RealWS(u, p);
  };
  Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });

  // API usada pela página de agendamento do site
  window.DemoDB = {
    db: () => db, persist, RPC, PgErr, at, localParts, addDays, todayLocal,
    reset() { localStorage.removeItem(KEY); db = seed(); persist(); },
    publicBooking({ name, phone, email, service, starts_at }) {
      const ph = '+55' + phone.replace(/\D/g, '');
      validateSlot(service, starts_at, null, null, true);
      let p = db.patients.find(x => x.phone === ph);
      if (!p) { p = { ...DEFAULTS.patients(), full_name: name, phone: ph, email: email || null, consent_at: now(), consent_version: 'v1' }; db.patients.push(p); }
      const svc = svcOf(service), a = { id: uuid(), patient_id: p.id, service_code: service, assessment_id: null, plan_id: null, starts_at, ends_at: new Date(new Date(starts_at).getTime() + svc.duration_minutes * 6e4).toISOString(), buffer_minutes: settings().buffer_minutes, status: 'pending', source: 'public', modality: 'online', meeting_platform: svc.default_platform, meeting_url: null, price_cents: svc.price_cents, payment_method: null, payment_status: 'pending', admin_notes: null, status_reason: null, gcal_event_id: null, gcal_synced_at: null, created_at: now(), updated_at: now() };
      db.appointments.push(a); logEvent(a.id, 'created_public', null, 'pending', starts_at, null, null);
      notify('new_appointment', a.id, 'Nova solicitação pelo site'); persist();
      return a;
    }
  };
})();
