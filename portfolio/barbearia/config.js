// Chave pública (anon). Ela só chama as funções bb_ liberadas para o público; segredo nenhum fica aqui.
window.BB = {
  url: 'https://dwuhofdspdkkeygmceie.supabase.co',
  key: 'sb_publishable_LG8jOIdpg7FHpYybR_xxMw_dZfutV-U',
  shop: 'navalha',
  tz: 'America/Sao_Paulo'
};

window.bbApi = {
  session() { try { return JSON.parse(localStorage.getItem('bb-session') || 'null'); } catch (e) { return null; } },
  saveSession(s) { try { s ? localStorage.setItem('bb-session', JSON.stringify(s)) : localStorage.removeItem('bb-session'); } catch (e) {} },
  async headers() {
    const h = { apikey: BB.key, 'Content-Type': 'application/json' };
    let s = this.session();
    if (s && s.expires_at && s.expires_at * 1000 < Date.now() + 60000 && s.refresh_token) s = await this.refresh(s);
    if (s && s.access_token) h.Authorization = 'Bearer ' + s.access_token;
    return h;
  },
  async refresh(s) {
    const r = await fetch(BB.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST', headers: { apikey: BB.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh_token }) });
    if (!r.ok) { this.saveSession(null); return null; }
    const n = await r.json(); this.saveSession(n); return n;
  },
  async auth(path, body) {
    const r = await fetch(BB.url + '/auth/v1/' + path, {
      method: 'POST', headers: { apikey: BB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.msg || j.error_description || j.message || ('auth ' + r.status)); e.status = r.status; throw e; }
    if (j.access_token) this.saveSession(j);
    return j;
  },
  async rpc(fn, body) {
    let r;
    try {
      r = await fetch(BB.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: await this.headers(), body: JSON.stringify(body || {}) });
    } catch (e) { const err = new Error('sem_conexao'); err.network = true; throw err; }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
    if (!r.ok) { const err = new Error((j && j.message) || ('rpc ' + r.status)); err.status = r.status; throw err; }
    return j;
  },
  async get(path) {
    let r;
    try { r = await fetch(BB.url + '/rest/v1/' + path, { headers: await this.headers() }); }
    catch (e) { const err = new Error('sem_conexao'); err.network = true; throw err; }
    if (!r.ok) { const err = new Error('get ' + r.status); err.status = r.status; throw err; }
    return r.json();
  }
};

window.bbFmt = {
  brl: c => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }),
  time: iso => new Date(iso).toLocaleTimeString('pt-BR', { timeZone: BB.tz, hour: '2-digit', minute: '2-digit', hour12: false }),
  day: iso => new Date(iso).toLocaleDateString('pt-BR', { timeZone: BB.tz, weekday: 'short', day: 'numeric', month: 'short' }),
  dayLong: iso => new Date(iso).toLocaleDateString('pt-BR', { timeZone: BB.tz, weekday: 'long', day: 'numeric', month: 'long' }),
  // "YYYY-MM-DD" local date of an instant, in the shop's time zone
  ymd: d => new Intl.DateTimeFormat('en-CA', { timeZone: BB.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d),
  phone: e => e ? e.replace(/^\+55(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3') : '',
  esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
};
window.bbRandom = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'[b & 63]).join(''); };
window.bbUuid = () => crypto.randomUUID ? crypto.randomUUID() : ([1e7]+-1e3+-4e3+-8e3+-1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
