// Demo da Feitiva: tudo fica no localStorage do visitante. Nada vai para servidor.
(() => {
  const KEY = 'psi_demo_v1';
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monday = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const uid = () => Math.random().toString(36).slice(2, 9);

  function seed() {
    const P = [
      ['Ana Beatriz Souza', '(11) 90000-0101', 'presencial'], ['Carlos Mendes', '(11) 90000-0102', 'online'],
      ['Juliana Prado', '(11) 90000-0103', 'presencial'], ['Rafael Lima', '(11) 90000-0104', 'online'],
      ['Fernanda Alves', '(11) 90000-0105', 'presencial'], ['Lucas Teixeira', '(11) 90000-0106', 'online'],
      ['Marina Costa', '(11) 90000-0107', 'presencial']
    ].map(([name, phone, mode], i) => ({ id: 'p' + i, name, phone, mode, price: 180, since: iso(addDays(new Date(), -30 * (i + 2))) }));
    // [patient, dia da semana 0=seg, hora]
    const slots = [[0, 0, '09:00'], [1, 0, '14:00'], [2, 1, '10:00'], [3, 1, '19:00'], [4, 2, '08:00'], [5, 2, '15:00'], [6, 3, '11:00'], [0, 3, '18:00'], [2, 4, '09:00'], [4, 4, '16:00']];
    const notes = ['Relatou melhora no sono. Seguimos com o registro de pensamentos.', 'Sessão focada em limites no trabalho. Combinamos tarefa para a semana.', 'Trouxe a conversa com a família. Retomar na próxima.', ''];
    const sessions = [];
    const now = new Date();
    for (const wk of [-1, 0]) {
      const m = addDays(monday(), wk * 7);
      slots.forEach(([pi, day, time], k) => {
        const start = `${iso(addDays(m, day))}T${time}`;
        const past = new Date(start) < now;
        const p = P[pi];
        const missed = past && k === 3 && wk === -1;
        sessions.push({ id: uid(), pid: p.id, start, mode: p.mode, price: p.price, source: 'painel',
          status: past ? (missed ? 'faltou' : 'realizada') : 'confirmada',
          paid: past && !missed && k % 4 !== 1, note: past && !missed ? notes[k % notes.length] : '' });
      });
    }
    // dois pedidos vindos do site, esperando confirmação
    const t = addDays(monday(), 7);
    sessions.push({ id: uid(), pid: null, name: 'Paula Ribeiro', phone: '(11) 90000-0201', start: `${iso(addDays(t, 1))}T17:00`, mode: 'online', price: 180, source: 'site', status: 'pendente', paid: false, note: '' });
    sessions.push({ id: uid(), pid: null, name: 'Diego Martins', phone: '(11) 90000-0202', start: `${iso(addDays(t, 3))}T10:00`, mode: 'presencial', price: 180, source: 'site', status: 'pendente', paid: false, note: '' });
    return { v: 1, patients: P, sessions, hours: ['08:00', '09:00', '10:00', '11:00', '14:00', '15:00', '16:00', '17:00', '18:00', '19:00'] };
  }

  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1) return s; } catch (e) {}
    const s = seed(); save(s); return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  window.PSI = {
    load, save, uid, iso, monday, addDays, pad,
    reset() { const s = seed(); save(s); return s; },
    esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    brl: n => 'R$ ' + Number(n || 0).toLocaleString('pt-BR'),
    // horários livres nos próximos dias úteis (o que o site mostra para pedir)
    freeSlots(s, days = 10) {
      const taken = new Set(s.sessions.filter(x => x.status !== 'cancelada').map(x => x.start));
      const out = []; const now = new Date();
      for (let i = 1; out.length < 24 && i <= days; i++) {
        const d = addDays(now, i); if (d.getDay() === 0 || d.getDay() === 6) continue;
        for (const h of s.hours) { const k = `${iso(d)}T${h}`; if (!taken.has(k)) out.push(k); }
      }
      return out;
    }
  };
})();
