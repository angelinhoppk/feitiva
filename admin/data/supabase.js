// Adaptador Supabase (Auth + PostgREST via fetch). Só usa URL + chave anon (públicas).
// Toda regra sensível roda no banco (RLS + RPCs). Sessão fica só em memória.
// ATENÇÃO: ainda não testado contra um Supabase real (ver docs/fei-002/FEI-002-B.md).

import { validateCostSettings } from './cost-settings.js';
import { businessDay, shiftDay } from '../reporting.js';

export class SessionExpiredError extends Error {
  constructor(message = 'Sua sessão expirou. Entre novamente — a última alteração não foi salva.') { super(message); this.code = 'SESSION_EXPIRED'; }
}

// Lê a resposta sem quebrar com corpo vazio ou não-JSON (ex.: página HTML de erro 502 do gateway).
async function readBody(res) {
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { message: `resposta inesperada do servidor (${res.status})`, raw: text.slice(0, 200) }; }
}

export function createSupabaseAdapter({ SUPABASE_URL, SUPABASE_ANON_KEY }, fetchImpl = (...a) => fetch(...a)) {
  const base = SUPABASE_URL.replace(/\/$/, '');
  let session = null;
  let refreshing = null;
  let authVersion = 0;

  // Renova com o refresh_token (uma vez por vez). Falhou → sessão encerrada, sem tentar de novo.
  function refresh() {
    if (!refreshing) {
      const version = authVersion;
      const refreshToken = session?.refresh_token;
      const pending = (async () => {
        const res = await fetchImpl(base + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: refreshToken }) });
        const data = await readBody(res);
        if (version !== authVersion) throw new SessionExpiredError();
        if (!res.ok || !data?.access_token) { session = null; throw new SessionExpiredError(); }
        session = withExpiry(data);
      })().finally(() => { if (refreshing === pending) refreshing = null; });
      refreshing = pending;
    }
    return refreshing;
  }
  const withExpiry = (s) => ({ ...s, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600) });

  async function call(path, { method = 'GET', body, prefer } = {}, retried = false) {
    const version = authVersion;
    if (session && !path.startsWith('/auth/') && session.expires_at - Date.now() / 1000 < 60) await refresh();
    if (version !== authVersion) throw new SessionExpiredError();
    const headers = { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
    if (session) headers.Authorization = `Bearer ${session.access_token}`;
    if (prefer) headers.Prefer = prefer;
    const res = await fetchImpl(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await readBody(res);
    if (!path.startsWith('/auth/') && version !== authVersion) throw new SessionExpiredError();
    if (res.status === 401 && session && !path.startsWith('/auth/')) {
      if (retried) { session = null; throw new SessionExpiredError(); }
      await refresh();
      if (version !== authVersion) throw new SessionExpiredError();
      return call(path, { method, body, prefer }, true);
    }
    if (session && res.status === 403 && data?.code === '42501' && data.message === 'acesso restrito ao painel') {
      ++authVersion;
      session = refreshing = null;
      throw new SessionExpiredError('Esta conta perdeu o acesso ao painel.');
    }
    if (!res.ok) throw new Error(data?.message || data?.error_description || data?.msg || `erro ${res.status}`);
    return data;
  }
  const rest = (p, o) => call('/rest/v1/' + p, o);
  const rpc = (fn, args) => rest('rpc/' + fn, { method: 'POST', body: args });
  async function verifyFactor(factorId, code) {
    const id = encodeURIComponent(factorId);
    const challenge = await call(`/auth/v1/factors/${id}/challenge`, { method: 'POST', body: {} });
    const data = await call(`/auth/v1/factors/${id}/verify`, { method: 'POST', body: { challenge_id: challenge.id, code } });
    session = withExpiry({ ...data, user: data.user || session.user });
  }

  return {
    mode: 'supabase',
    async signIn(email, password, totp) {
      const version = ++authVersion;
      session = refreshing = null;
      try {
        const data = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
        if (version !== authVersion) throw new SessionExpiredError();
        session = withExpiry(data);
        // MFA (TOTP): com fator verificado, a sessão só vale depois do código (aal2)
        const factor = (session.user?.factors || []).find((f) => f.factor_type === 'totp' && f.status === 'verified');
        if (factor) {
          if (!/^\d{6}$/.test(String(totp ?? ''))) { const e = new Error('Digite o código de 6 dígitos do aplicativo autenticador.'); e.code = 'MFA_REQUIRED'; throw e; }
          await verifyFactor(factor.id, String(totp));
          if (version !== authVersion) throw new SessionExpiredError();
        }
        if (!(await rpc('is_admin', {}))) throw new Error('esta conta não tem acesso ao painel (se a MFA for obrigatória, ative-a com outro administrador)');
        return { email: session.user?.email };
      } catch (err) {
        if (version === authVersion) session = refreshing = null;
        throw err;
      }
    },
    async signOut() {
      ++authVersion;
      const request = session ? call('/auth/v1/logout', { method: 'POST' }) : null;
      session = refreshing = null;
      await request;
    },
    async session() { return session ? { email: session.user?.email } : null; },

    listProducts: () => rest('products?select=*&order=sort,name'),
    async saveProduct(p) {
      const body = { name: p.name, description: p.description || null, serves: p.serves || null, capacity_units: p.capacity_units };
      if (Object.hasOwn(p, 'image_path')) body.image_path = p.image_path;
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

    async getSettings() {
      const [settings] = await rest('cost_settings?id=eq.true&select=*');
      if (!settings) throw new Error('Configurações de custos indisponíveis.');
      return settings;
    },
    async saveSettings(settings) {
      const rows = await rest('cost_settings?id=eq.true', {
        method: 'PATCH', body: validateCostSettings(settings), prefer: 'return=representation',
      });
      if (rows?.length !== 1) throw new Error('Não foi possível salvar as configurações de custos.');
    },
    simulate: (pid, o = {}) => rpc('simulate_price', { pid, margin: o.margin ?? null, pct_fees: o.pctFees ?? null, discount: o.discount ?? 0, recipe_version: o.version ?? null }),
    saveSimulation: (pid, o = {}) => rpc('save_price_simulation', { pid, margin: o.margin ?? null, pct_fees: o.pctFees ?? null, discount: o.discount ?? 0, recipe_version: o.version ?? null }),
    listSimulations: (pid) => rest(`price_simulations?select=*&product_id=eq.${pid}&order=created_at.desc&limit=12`),
    publishPrice: (simId, expectedCents) => rpc('publish_price', { simulation_id: simId, expected_price_cents: expectedCents }),

    async listOrders() {
      const select = 'id,public_code,event_date,status,fulfillment,address,notes,capacity_units,capacity_reserved,'
        + 'quoted_total_cents,source,created_at,review_reason,customer:customers(name,phone,email),'
        + 'items:order_items(id,product_id,product_name,qty,unit_price_cents,extra_cents,options_snapshot,customization)';
      // A-12: só encomendas em andamento ou com data nos últimos 120 dias (histórico completo nos relatórios)
      const since = shiftDay(businessDay(new Date()), -120);
      const rows = await rest(`orders?select=${select}&or=(status.in.(solicitado,orcado,confirmado,em_producao,pronto),event_date.gte.${since})&order=event_date,id&limit=1000`);
      if (rows.length === 1000) rows.truncated = true;
      return rows;
    },
    async listReportOrders(from, to) {
      const query = new URLSearchParams({
        select: 'created_at,status,quoted_total_cents,source,fulfillment,customer_id,items:order_items(product_id,product_name,qty)',
        and: `(created_at.gte.${shiftDay(from, -1)}T00:00:00Z,created_at.lt.${shiftDay(to, 2)}T00:00:00Z)`,
        order: 'created_at,id', limit: '100',
      });
      const result = [];
      for (let offset = 0; offset <= 1000; offset += 100) {
        query.set('offset', offset);
        const rows = await rest('orders?' + query);
        if (offset === 1000 && rows.length) throw new Error('O período tem muitos pedidos. Selecione um intervalo menor.');
        result.push(...rows.filter((order) => {
          const day = businessDay(new Date(order.created_at));
          return day >= from && day <= to;
        }));
        if (rows.length < 100) return result;
      }
    },
    salesSummary: (from_day, to_day) => rpc('admin_sales_summary', { from_day, to_day }),
    listOrderOptions: () => rest('product_options?select=*&active=eq.true&order=sort,id'),
    createOrder: (payload) => rpc('admin_create_order', { payload }),
    findCustomersByPhone: (raw_phone) => rpc('admin_find_customers_by_phone', { raw_phone }),
    rotateManualTracking: (order_id) => rpc('admin_rotate_manual_tracking', { order_id }),
    inventoryOverview: () => rpc('admin_inventory_overview', {}),
    listInventoryMovements: (before, ingredient) => rest('inventory_movements?select=*&order=id.desc&limit=100'
      + (before ? '&id=lt.' + encodeURIComponent(before) : '') + (ingredient ? '&ingredient_id=eq.' + encodeURIComponent(ingredient) : '')),
    listInventoryRecipes: (ids) => ids.length ? rest('order_inventory_recipes?select=*&order_item_id=in.(' + ids.map(encodeURIComponent).join(',') + ')') : [],
    listInventoryExceptions: () => rest('inventory_order_exceptions?select=*&order=id.desc&limit=50'),
    async listSuppliers() {
      const rows = await rest('suppliers?select=*,links:supplier_ingredients(ingredient_id)&order=name,id');
      return rows.map(({ links, ...row }) => ({ ...row, ingredients: links.map((link) => link.ingredient_id) }));
    },
    listPurchases: () => rest('purchases?select=*,items:purchase_items(*)&order=purchase_date.desc,id'),
    inventoryCommand: (command, payload, request_id) => rpc('admin_inventory', { command, payload, request_id }),
    financeOverview: (from_day,to_day) => rpc('admin_finance_overview', { from_day,to_day }),
    async financeHistory(id) {
      const query = '?select=*&obligation_id=eq.' + encodeURIComponent(id) + '&order=id.desc';
      const [transactions, adjustments] = await Promise.all([rest('finance_transactions'+query),rest('finance_adjustments'+query)]);
      return { transactions, adjustments };
    },
    financeCommand: (command,payload,request_id) => rpc('admin_finance', { command,payload,request_id }),
    requoteOrder: (id, cents, reason) => rpc('admin_requote_order', { oid:id, total_cents:cents, reason }),
    mergeCustomers: (keep, merge, reason) => rpc('admin_merge_customers', { keep_id:keep, merge_id:merge, reason }),
    quoteOrder: (id, cents) => rpc('admin_quote_order', { oid: id, total_cents: cents }),
    async setOrderStatus(id,status,shortageReason) {
      const result = await rpc('admin_transition_order', { oid:id,next_status:status,shortage_reason:shortageReason ?? null });
      if (result?.error) { const e = new Error(result.error); e.code = 'STOCK_BLOCKED'; throw e; }
    },
    inventoryReadiness: () => rpc('admin_inventory_readiness', {}),
    async mfaFactors() { const user = await call('/auth/v1/user'); return (user?.factors || []).filter((f) => f.factor_type === 'totp'); },
    async enrollMfa() {
      const f = await call('/auth/v1/factors', { method: 'POST', body: { factor_type: 'totp', friendly_name: 'Painel Maison Rosé ' + new Date().toISOString().slice(0, 10) } });
      return { id: f.id, qr: f.totp?.qr_code, secret: f.totp?.secret };
    },
    confirmMfa: (factorId, code) => verifyFactor(factorId, code),
    async searchCustomers(q) {
      const digits = String(q ?? '').replace(/\D/g, '');
      const text = String(q ?? '').normalize('NFC').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 60);
      const filter = digits.length >= 8 ? `phone=like.*${digits.slice(-11)}*` : text ? `name=ilike.*${encodeURIComponent(text)}*` : '';
      const rows = await rest(`customers?select=id,name,phone,email,merged_into,anonymized_at,orders(event_date,status)&order=name&limit=50${filter ? '&' + filter : ''}`);
      return rows.map(({ orders = [], ...c }) => ({ ...c, orders: orders.length,
        lastOrder: orders.reduce((m, o) => (o.event_date > m ? o.event_date : m), ''), open: orders.some((o) => !['entregue', 'cancelado'].includes(o.status)) }));
    },
    anonymizeCustomer: (id, reason) => rpc('admin_anonymize_customer', { customer:id, reason }),
    privacyCandidates: (months) => rpc('admin_privacy_candidates', { months }),
    listAllOptions: () => rest('product_options?select=*&order=product_id,sort,id'),
    saveOptionFactor: (id, factor, needsReview) => rest(`product_options?id=eq.${encodeURIComponent(id)}`, { method:'PATCH', body:{ production_factor:factor, needs_review:needsReview } }),
    ingredientCostSuggestions: () => rpc('admin_ingredient_cost_suggestions', {}),
    applyIngredientCost: (ingredient, source, reason) => rpc('admin_apply_ingredient_cost', { ingredient, source, reason }),

    listCapacity: (from, to) => rest(`capacity_days?select=*&day=gte.${from}&day=lte.${to}&order=day`),
    async setCapacity(day, units) {
      const r = await rest(`capacity_days?day=eq.${day}`, { method: 'PATCH', body: { capacity_units: units }, prefer: 'return=representation' });
      if (!r.length) await rest('capacity_days', { method: 'POST', body: { day, capacity_units: units } });
    },
  };
}
