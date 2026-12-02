// Demo da Feitiva: tudo fica no localStorage do visitante. Nada vai para servidor.
(() => {
  const KEY = 'psi_demo_v2';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monday = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const uid = () => Math.random().toString(36).slice(2, 9);
  const meet = () => 'https://meet.google.com/' + ['abc', 'xyz', 'psi'][Math.random() * 3 | 0] + '-demo-' + uid().slice(0, 4);

  const SERVICES = {
    individual: { name: 'Psicoterapia individual', min: 50, price: 180, site: true },
    casal: { name: 'Terapia de casal', min: 80, price: 260, site: true },
    avaliacao: { name: 'Avaliação neuropsicológica', min: 60, price: 300, site: false }
  };

  function seed() {
    const P = [
      ['Ana Beatriz Souza', '(11) 90000-0101', 'ana@exemplo.com'], ['Carlos Mendes', '(11) 90000-0102', ''],
      ['Juliana Prado', '(11) 90000-0103', 'ju@exemplo.com'], ['Rafael Lima', '(11) 90000-0104', ''],
      ['Fernanda Alves', '(11) 90000-0105', 'fe@exemplo.com'], ['Lucas Teixeira', '(11) 90000-0106', ''],
      ['Marina Costa', '(11) 90000-0107', 'marina@exemplo.com']
    ].map(([name, phone, email], i) => ({ id: 'p' + i, name, phone, email, status: 'ativo', since: iso(addDays(new Date(), -30 * (i + 2))), notes: '' }));
    P[6].status = 'inativo';
    // [paciente, serviço, dia (0=seg), hora]
    const slots = [[0, 'individual', 0, '09:00'], [1, 'individual', 0, '14:00'], [2, 'casal', 1, '10:00'], [3, 'individual', 1, '19:00'], [4, 'avaliacao', 2, '08:00'], [5, 'individual', 2, '15:00'], [0, 'individual', 3, '18:00'], [2, 'individual', 4, '09:00'], [4, 'avaliacao', 4, '16:00']];
    const sessions = [], reports = [], now = new Date();
    const texts = ['Relatou melhora no sono. Seguimos com o registro de pensamentos.', 'Sessão sobre limites no trabalho. Combinamos uma tarefa para a semana.', 'Aplicação de testes de atenção e memória. Paciente colaborativo.', 'Trouxe a conversa com a família. Retomar na próxima sessão.'];
    for (const wk of [-1, 0]) {
      const m = addDays(monday(), wk * 7);
      slots.forEach(([pi, sv, day, time], k) => {
        const start = `${iso(addDays(m, day))}T${time}`, past = new Date(start) < now, p = P[pi];
        const missed = past && k === 3 && wk === 0;
        const s = { id: uid(), pid: p.id, service: sv, start, price: SERVICES[sv].price, source: 'painel', link: meet(),
          status: past ? (missed ? 'faltou' : 'realizada') : 'confirmada',
          pay: past && !missed && k % 3 !== 1 ? ['pix', 'debito', 'credito'][k % 3] : null, note: '' };
        sessions.push(s);
        if (s.status === 'realizada' && k % 2 === 0) reports.push({ id: uid(), pid: p.id, sid: s.id, date: start.slice(0, 10), title: 'Sessão ' + start.slice(8, 10) + '/' + start.slice(5, 7), content: texts[k % texts.length], versions: k === 0 && wk === -1 ? [{ at: start.slice(0, 10), content: 'Relatou melhora no sono.' }] : [] });
      });
    }
    const t = addDays(monday(), 7);
    sessions.push({ id: uid(), pid: null, name: 'Paula Ribeiro', phone: '(11) 90000-0201', service: 'individual', start: `${iso(addDays(t, 1))}T17:00`, price: 180, source: 'site', status: 'pendente', pay: null, note: '', link: '' });
    sessions.push({ id: uid(), pid: null, name: 'Diego e Bruna Martins', phone: '(11) 90000-0202', service: 'casal', start: `${iso(addDays(t, 3))}T10:00`, price: 260, source: 'site', status: 'pendente', pay: null, note: '', link: '' });
    const assessments = [
      { id: uid(), pid: 'p4', stage: 'andamento', planned: 6, done: 2, total: 2400, started: iso(addDays(new Date(), -10)) },
      { id: uid(), pid: 'p1', stage: 'laudo', planned: 5, done: 5, total: 2000, started: iso(addDays(new Date(), -40)) }
    ];
    return {
      v: 2, services: SERVICES, patients: P, sessions, reports, assessments,
      periods: { 1: [['08:00', '12:00'], ['14:00', '20:00']], 2: [['08:00', '12:00'], ['14:00', '20:00']], 3: [['08:00', '12:00'], ['14:00', '20:00']], 4: [['08:00', '12:00'], ['14:00', '20:00']], 5: [['08:00', '12:00'], ['14:00', '17:00']], 6: [] },
      blocks: [{ id: uid(), from: iso(addDays(monday(), 21)), to: iso(addDays(monday(), 25)), reason: 'Congresso de psicologia' }],
      rules: { notice: 6, horizon: 22, capacity: 6, gap: 10 },
      msgs: {
        confirmacao: 'Oi, {nome}! Sua sessão de {servico} está confirmada para {data} às {hora}. O link da sala é enviado 10 minutos antes. 🌿',
        lembrete: 'Oi, {nome}! Lembrando da sua sessão amanhã, {data} às {hora}. Pode confirmar respondendo SIM?',
        pagamento: 'Oi, {nome}! Segue a chave Pix para o pagamento da sessão de {data}: helena@exemplo.com. Obrigada!'
      }
    };
  }

  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 2) return s; } catch (e) {}
    const s = seed(); save(s); return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  function freeSlots(s, service = 'individual') {
    const taken = new Set(s.sessions.filter(x => !['cancelada', 'recusada'].includes(x.status)).map(x => x.start));
    const out = [], now = new Date(), min = new Date(now.getTime() + s.rules.notice * 36e5);
    for (let i = 0; i <= s.rules.horizon && out.length < 40; i++) {
      const d = addDays(now, i), day = iso(d), wd = d.getDay();
      if (s.blocks.some(b => day >= b.from && day <= b.to)) continue;
      const count = s.sessions.filter(x => x.start.startsWith(day) && !['cancelada', 'recusada'].includes(x.status)).length;
      if (count >= s.rules.capacity) continue;
      for (const [a, b] of s.periods[wd] || []) {
        for (let h = +a.slice(0, 2); h + s.services[service].min / 60 <= +b.slice(0, 2) + (+b.slice(3) / 60) + 1e-9; h++) {
          const k = `${day}T${pad(h)}:00`;
          if (!taken.has(k) && new Date(k) > min) out.push(k);
        }
      }
    }
    return out;
  }

  window.PSI = {
    load, save, uid, iso, monday, addDays, pad, meet, freeSlots,
    reset() { const s = seed(); save(s); return s; },
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    brl: n => 'R$ ' + Number(n || 0).toLocaleString('pt-BR')
  };
})();
