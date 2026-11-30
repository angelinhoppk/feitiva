// Adaptador Supabase (Auth + PostgREST via fetch). Só usa URL + chave anon (públicas).
// Toda regra sensível roda no banco (RLS + RPCs). Sessão fica só em memória.
// ATENÇÃO: ainda não testado contra um Supabase real (ver docs/fei-002/FEI-002-B.md).

export function createSupabaseAdapter({ SUPABASE_URL, SUPABASE_ANON_KEY }) {
  const base = SUPABASE_URL.replace(/\/$/, '');
  let session = null;

  async function call(path, { method = 'GET', body, prefer } = {}) {
    const headers = { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
    if (session) headers.Authorization = `Bearer ${session.access_token}`;
    if (prefer) headers.Prefer = prefer;
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    if (!res.ok) {
      if (res.status === 401) session = null;
      throw new Error(data?.message || data?.error_description || data?.msg || `erro ${res.status}`);
    }
    return data;
  }
  const rest = (p, o) => call('/rest/v1/' + p, o);
  const rpc = (fn, args) => rest('rpc/' + fn, { method: 'POST', body: args });

  return {
    mode: 'supabase',
    async signIn(email, password) {
      session = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
      if (!(await rpc('is_admin', {}))) { session = null; throw new Error('esta conta não tem acesso ao painel'); }
      return { email: session.user?.email };
    },
    async signOut() { try { await call('/auth/v1/logout', { method: 'POST' }); } finally { session = null; } },
    async session() { return session ? { email: session.user?.email } : null; },

    listProducts: () => rest('products?select=*&order=sort,name'),
    async saveProduct(p) {
      const body = { name: p.name, description: p.description || null, serves: p.serves || null, capacity_units: p.capacity_units };
      if (p.id) return rest(`products?id=eq.${p.id}`, { method: 'PATCH', body });
      const slug = p.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      return rest('products', { method: 'POST', body: { ...body, slug, is_demo: false } });
    },
    setPublished: (id, visible) => rpc('set_product_published', { pid: id, visible }),

    async listIngredients() {
      const rows = await rest('ingredients?select=*,recipe_items(id)&order=name');
      return rows.map(({ recipe_items, ...i }) => ({ ...i, used: recipe_items.length > 0 }));
    },
    saveIngredient(i) {
      const body = { name: i.name, purchase_qty: i.purchase_qty, purchase_unit: i.purchase_unit, purchase_cost_cents: i.purchase_cost_cents };
      return i.id ? rest(`ingredients?id=eq.${i.id}`, { method: 'PATCH', body }) : rest('ingredients', { method: 'POST', body: { ...body, is_demo: false } });
    },
    deleteIngredient: (id) => rest(`ingredients?id=eq.${id}`, { method: 'DELETE' }),

    async listRecipes(pid) {
      const rows = await rest(`recipes?select=*,recipe_items(*,ingredient:ingredients(*))&product_id=eq.${pid}&order=version.desc`);
      return rows.map(({ recipe_items, ...r }) => ({ ...r, items: recipe_items }));
    },
    createRecipeVersion: (pid, payload) => rpc('create_recipe_version', { pid, payload }),

    async getSettings() { return (await rest('cost_settings?select=*'))[0]; },
    simulate: (pid, o = {}) => rpc('simulate_price', { pid, margin: o.margin ?? null, pct_fees: o.pctFees ?? null, discount: o.discount ?? 0, recipe_version: o.version ?? null }),
    saveSimulation: (pid, o = {}) => rpc('save_price_simulation', { pid, margin: o.margin ?? null, pct_fees: o.pctFees ?? null, discount: o.discount ?? 0, recipe_version: o.version ?? null }),
    listSimulations: (pid) => rest(`price_simulations?select=*&product_id=eq.${pid}&order=created_at.desc&limit=12`),
    publishPrice: (simId, expectedCents) => rpc('publish_price', { simulation_id: simId, expected_price_cents: expectedCents }),

    async listOrders() {
      const rows = await rest('orders?select=*,customer:customers(name,phone,email),items:order_items(*)&order=event_date');
      return rows;
    },
    quoteOrder: (id, cents) => rpc('admin_quote_order', { oid: id, total_cents: cents }),
    setOrderStatus: (id, status) => rpc('admin_set_order_status', { oid: id, new_status: status }),

    listCapacity: (from, to) => rest(`capacity_days?select=*&day=gte.${from}&day=lte.${to}&order=day`),
    async setCapacity(day, units) {
      const r = await rest(`capacity_days?day=eq.${day}`, { method: 'PATCH', body: { capacity_units: units }, prefer: 'return=representation' });
      if (!r.length) await rest('capacity_days', { method: 'POST', body: { day, capacity_units: units } });
    },
  };
}
