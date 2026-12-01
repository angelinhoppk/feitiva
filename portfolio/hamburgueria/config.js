// Chave pública (anon): só pode ler as tabelas nc_ e chamar as funções nc_. Segredos nunca ficam aqui.
window.NC = {
  url: 'https://dwuhofdspdkkeygmceie.supabase.co',
  key: 'sb_publishable_LG8jOIdpg7FHpYybR_xxMw_dZfutV-U',
  wa: '5511915367166'
};
window.ncApi = {
  async get(path) {
    const r = await fetch(NC.url + '/rest/v1/' + path, { headers: { apikey: NC.key } });
    if (!r.ok) throw new Error('get ' + r.status);
    return r.json();
  },
  async rpc(fn, body) {
    const r = await fetch(NC.url + '/rest/v1/rpc/' + fn, {
      method: 'POST',
      headers: { apikey: NC.key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
    if (!r.ok) {
      let m = ''; try { m = (await r.json()).message || ''; } catch (e) {}
      const err = new Error(m || 'rpc ' + r.status); err.code = m; throw err;
    }
    const t = await r.text(); return t ? JSON.parse(t) : null;
  }
};
window.brl = n => 'R$ ' + String(n).replace('.', ',');
