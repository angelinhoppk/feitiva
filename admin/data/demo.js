// Adaptador de DEMONSTRAÇÃO: dados fictícios em memória (somem ao recarregar). Não usa localStorage.
// Reproduz as regras do banco (supabase/migrations) para a interface poder ser avaliada sem Supabase.
import { calcPrice, simulateDiscount, breakEven, unitCost, recipeCost, UNITS } from '../../lib/pricing.js';
import { validateCostSettings } from './cost-settings.js';
import { createInventoryDemo } from './inventory-demo.js';
import { createFinanceDemo } from './finance-demo.js';
import { businessDay, salesMetrics } from '../reporting.js';

const uid = () => crypto.randomUUID();
const clone = (v) => structuredClone(v);
const fail = (msg) => { throw new Error(msg); };
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const normalizePhone = (value) => value?.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');

const PRODUCTS = [
  ['rose-de-framboesa', 'Rosé de Framboesa', 'Mousse de framboesa, chantilly e pão de ló de amêndoas. O bolo assinatura da casa.', 'img/hero-960.webp', '10 a 12 fatias', 2, 12990],
  ['framboesa-real', 'Framboesa Real', 'Massa de baunilha, creme de framboesa e frutas frescas.', 'img/framboesa-real-34.webp', '10 fatias', 1, 8990],
  ['red-velvet-da-casa', 'Red Velvet da Casa', 'Massa red velvet com cream cheese suave.', 'img/red-velvet-34.webp', '12 fatias', 1, 10990],
  ['rose-chantilly', 'Rosé Chantilly', 'Pão de ló leve, chantilly de rosas e morangos.', 'img/rose-chantilly-34.webp', '10 fatias', 1, 9990],
  ['morango-e-baunilha', 'Morango & Baunilha', 'Clássico de baunilha com morangos frescos.', 'img/morango-baunilha-34.webp', '10 fatias', 1, 9490],
  ['mirtilo-nevado', 'Mirtilo Nevado', 'Massa de limão siciliano, creme de mirtilo e merengue.', 'img/mirtilo-nevado-34.webp', '12 fatias', 1, 11990],
];
const INGREDIENTS = [
  ['Farinha de trigo', 5, 'kg', 2990], ['Açúcar refinado', 5, 'kg', 2490], ['Ovos', 30, 'un', 2700], ['Manteiga sem sal', 500, 'g', 2290],
  ['Creme de leite fresco', 1, 'l', 2490], ['Framboesa congelada', 1, 'kg', 5990], ['Morango', 1, 'kg', 1990], ['Mirtilo', 500, 'g', 2490],
  ['Cream cheese', 1, 'kg', 4990], ['Farinha de amêndoas', 1, 'kg', 8990], ['Leite integral', 1, 'l', 549],
];
const RECIPES = {
  'rose-de-framboesa': [['Farinha de amêndoas', 150, 'g'], ['Ovos', 6, 'un'], ['Açúcar refinado', 250, 'g'], ['Creme de leite fresco', 600, 'ml'], ['Framboesa congelada', 0.5, 'kg']],
  'framboesa-real': [['Farinha de trigo', 300, 'g'], ['Ovos', 5, 'un'], ['Açúcar refinado', 250, 'g'], ['Manteiga sem sal', 150, 'g'], ['Framboesa congelada', 300, 'g']],
  'red-velvet-da-casa': [['Farinha de trigo', 350, 'g'], ['Ovos', 4, 'un'], ['Açúcar refinado', 300, 'g'], ['Cream cheese', 400, 'g'], ['Leite integral', 250, 'ml']],
  'rose-chantilly': [['Farinha de trigo', 250, 'g'], ['Ovos', 6, 'un'], ['Açúcar refinado', 250, 'g'], ['Creme de leite fresco', 500, 'ml'], ['Morango', 300, 'g']],
  'morango-e-baunilha': [['Farinha de trigo', 300, 'g'], ['Ovos', 5, 'un'], ['Açúcar refinado', 250, 'g'], ['Creme de leite fresco', 400, 'ml'], ['Morango', 500, 'g']],
  'mirtilo-nevado': [['Farinha de trigo', 300, 'g'], ['Ovos', 6, 'un'], ['Açúcar refinado', 350, 'g'], ['Manteiga sem sal', 150, 'g'], ['Mirtilo', 300, 'g']],
};
const TRANSITIONS = { solicitado: ['cancelado'], orcado: ['confirmado', 'cancelado'], confirmado: ['em_producao', 'cancelado'], em_producao: ['pronto', 'cancelado'], pronto: ['entregue', 'cancelado'] };
const RESERVED = ['confirmado', 'em_producao', 'pronto', 'entregue'];

function seed() {
  const db = { products: [], options: [], ingredients: [], recipes: [], items: [], sims: [], pubs: [], capacity: [], orders: [], events: [], inventoryExceptions: [], manualAttempts: new Map() };
  db.settings = { labor_hour_cents: 2500, overhead_monthly_cents: 150000, units_monthly: 120, fixed_fee_cents: 0, pct_fees: 0.05, default_margin: 0.3 };
  PRODUCTS.forEach(([slug, name, description, image_path, serves, cap, price], i) => db.products.push({ id: uid(), slug, name, description, image_path, serves, capacity_units: cap, published: true, published_price_cents: price, published_at: new Date().toISOString(), sort: i, is_demo: true }));
  db.products.push({ id: uid(), slug: 'bolo-teste-rascunho', name: 'Bolo em teste (rascunho)', description: 'Produto não publicado.', image_path: null, serves: null, capacity_units: 1, published: false, published_price_cents: null, published_at: null, sort: 9, is_demo: true });
  for (const p of db.products.filter((x) => x.published)) {
    [['tamanho', 'Tamanho padrão', 0, 0], ['tamanho', 'Tamanho grande (+50%)', 4500, 1], ['decoracao', 'Escrita no topo', 1000, 0]].forEach(([kind, label, extra_cents, capacity_extra], sort) =>
      db.options.push({ id: uid(), product_id: p.id, kind, label, extra_cents, capacity_extra, active: true, sort }));
  }
  INGREDIENTS.forEach(([name, purchase_qty, purchase_unit, purchase_cost_cents]) => db.ingredients.push({ id: uid(), name, purchase_qty, purchase_unit, purchase_cost_cents, is_demo: true }));
  for (const p of db.products.filter((x) => RECIPES[x.slug])) {
    const big = p.slug === 'rose-de-framboesa';
    const r = { id: uid(), product_id: p.id, version: 1, yield_units: 1, loss_pct: big ? 0.08 : 0.05, packaging_cents: big ? 900 : 700, labor_minutes: big ? 150 : 90, notes: 'Ficha demonstrativa', created_at: new Date().toISOString() };
    db.recipes.push(r);
    for (const [ing, qty, unit] of RECIPES[p.slug]) db.items.push({ id: uid(), recipe_id: r.id, ingredient_id: db.ingredients.find((i) => i.name === ing).id, qty, unit });
  }
  for (let n = 0; n <= 60; n++) { const d = addDays(n); db.capacity.push({ day: iso(d), capacity_units: d.getDay() === 1 ? 0 : 6, used_units: 0 }); }
  // encomendas fictícias em vários estados
  const mk = (n, slug, qty, status, dayOffset, ful = 'retirada') => {
    const p = db.products.find((x) => x.slug === slug); let day = addDays(dayOffset); if (day.getDay() === 1) day = addDays(dayOffset + 1);
    const cap = p.capacity_units * qty;
    const o = { id: uid(), public_code: 'MR-DEMO' + String(n).padStart(2, '0'), status: 'solicitado', event_date: iso(day), fulfillment: ful, address: ful === 'entrega' ? 'Endereço fictício de demonstração, 100' : null,
      notes: n % 3 === 0 ? 'Escrever “Parabéns” no topo (exemplo)' : null, capacity_units: cap, capacity_reserved: false, quoted_total_cents: null, source: 'site', is_demo: true, created_at: addDays(-3 + (n % 3)).toISOString(),
      customer: { id: uid(), name: `Cliente Demonstração ${n}`, phone: `1190000${String(1000 + n)}`, email: null },
      items: [{ product_id: p.id, product_name: p.name, qty, unit_price_cents: p.published_price_cents, extra_cents: 0, options_snapshot: [], capacity_units: cap }] };
    db.orders.push(o); db.events.push({ order_id: o.id, from_status: null, to_status: 'solicitado', note: 'pedido feito pelo site', created_at: o.created_at });
    const path = { solicitado: [], orcado: ['orcado'], confirmado: ['orcado', 'confirmado'], em_producao: ['orcado', 'confirmado', 'em_producao'], pronto: ['orcado', 'confirmado', 'em_producao', 'pronto'], entregue: ['orcado', 'confirmado', 'em_producao', 'pronto', 'entregue'], cancelado: ['cancelado'] }[status];
    for (const s of path) {
      if (s === 'orcado') { o.quoted_total_cents = p.published_price_cents * qty + (ful === 'entrega' ? 1500 : 0); }
      if (s === 'confirmado') { const c = db.capacity.find((x) => x.day === o.event_date); if (c) { c.used_units += cap; o.capacity_reserved = true; } }
      db.events.push({ order_id: o.id, from_status: o.status, to_status: s, note: null, created_at: o.created_at }); o.status = s;
    }
  };
  mk(1, 'rose-de-framboesa', 1, 'solicitado', 4); mk(2, 'mirtilo-nevado', 1, 'solicitado', 9, 'entrega'); mk(3, 'red-velvet-da-casa', 2, 'orcado', 6);
  mk(4, 'framboesa-real', 1, 'confirmado', 3); mk(5, 'rose-chantilly', 1, 'confirmado', 5, 'entrega'); mk(6, 'morango-e-baunilha', 1, 'em_producao', 2);
  mk(7, 'rose-de-framboesa', 1, 'pronto', 2); mk(8, 'framboesa-real', 1, 'entregue', -2); mk(9, 'mirtilo-nevado', 1, 'cancelado', 7);
  return db;
}

const customerKey = (c) => c?._key || `c-${(c?.phone || '').replace(/\D/g, '')}-${(c?.name || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

export function createDemoAdapter() {
  let db = seed();
  const purchaseTransition = (purchase, status) => finance.transition('purchases',purchase,status);
  const makeFinance = () => createFinanceDemo(db, () => inventory.costMovements(), (ids) => inventory.approvals(ids));
  let inventory = createInventoryDemo(db,purchaseTransition), finance = makeFinance();
  let session = null;
  const demoCustomers = () => {
    db.customerMeta ||= {};
    const map = new Map();
    for (const o of db.orders) {
      const id = customerKey(o.customer);
      const c = map.get(id) || { id, name: o.customer?.name, phone: o.customer?.phone || '', email: o.customer?.email || null, orders: 0, lastOrder: '', open: false, ...db.customerMeta[id] };
      c.orders += 1; if (o.event_date > c.lastOrder) c.lastOrder = o.event_date;
      if (!['entregue', 'cancelado'].includes(o.status)) c.open = true;
      map.set(id, c);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
  };
  const need = () => { if (!session) fail('sessão expirada: entre novamente'); };
  const product = (id) => db.products.find((p) => p.id === id) || fail('produto não encontrado');
  function recordQuote(order, cents) {
    const now = new Date().toISOString();
    db.events.push({ order_id: order.id, from_status: order.status, to_status: 'orcado', note: 'orçamento', created_at: now });
    order.quoted_total_cents = cents;
    order.quoted_at = now;
    order.status = 'orcado';
  }
  const recipeWithItems = (r) => ({ ...r, items: db.items.filter((i) => i.recipe_id === r.id).map((i) => ({ ...i, ingredient: db.ingredients.find((g) => g.id === i.ingredient_id) })) });

  function simulate(pid, { margin = null, pctFees = null, discount = 0, version = null } = {}) {
    const s = db.settings;
    const rs = db.recipes.filter((r) => r.product_id === pid && (version == null || r.version === version)).sort((a, b) => b.version - a.version);
    const r = rs[0] || fail('produto sem ficha técnica');
    const m = margin ?? s.default_margin, f = pctFees ?? s.pct_fees;
    if (!(m >= 0 && m < 1 && f >= 0 && f < 1)) fail('margem e taxas precisam ficar entre 0 e 100%');
    if (!(discount >= 0 && discount < 1)) fail('desconto precisa ficar entre 0 e 100%');
    const full = recipeWithItems(r);
    const items = full.items.map((i) => {
      const cpb = unitCost({ purchaseQty: i.ingredient.purchase_qty, purchaseUnit: i.ingredient.purchase_unit, purchaseCost: i.ingredient.purchase_cost_cents / 100 });
      return { ingredient: i.ingredient.name, qty: i.qty, unit: i.unit, purchaseUnit: i.ingredient.purchase_unit, costPerBase: cpb, cost: i.qty * UNITS[i.unit].toBase * cpb };
    });
    const perUnit = recipeCost({ items: items.map((i) => ({ qty: i.qty, unit: i.unit, purchaseUnit: i.purchaseUnit, costPerBaseUnit: i.costPerBase })), yieldUnits: r.yield_units, lossPct: r.loss_pct });
    const inputs = { ingredientCost: perUnit, packagingCost: r.packaging_cents / 100, laborHours: r.labor_minutes / 60, laborHourCost: s.labor_hour_cents / 100, overheadMonthly: s.overhead_monthly_cents / 100, unitsMonthly: s.units_monthly, fixedFees: s.fixed_fee_cents / 100, pctFees: f, margin: m, discount };
    const { discount: _d, ...calcIn } = inputs;
    const res = calcPrice(calcIn);
    res.discounted = (({ finalPrice, profit, marginOnRevenue }) => ({ price: finalPrice, profit, marginOnRevenue }))(simulateDiscount({ price: res.price, discount, totalCost: res.totalCost, pctFees: f }));
    res.breakEvenUnits = breakEven({ price: res.price, variableCost: res.variableCost, pctFees: f, overheadMonthly: inputs.overheadMonthly }).units;
    const net = items.reduce((a, i) => a + i.cost, 0);
    return { productId: pid, recipeId: r.id, recipeVersion: r.version, inputs,
      costSnapshot: { recipeId: r.id, version: r.version, yieldUnits: r.yield_units, lossPct: r.loss_pct, items, netCost: net, grossCost: net / (1 - r.loss_pct), ingredientCostPerUnit: perUnit, packagingCents: r.packaging_cents, laborMinutes: r.labor_minutes },
      result: res };
  }

  return {
    mode: 'demo',
    async signIn() { await wait(); session = { email: 'demonstracao@exemplo.test' }; return clone(session); },
    async signOut() { session = null; },
    async session() { return clone(session); },
    async reset() { db = seed(); inventory = createInventoryDemo(db,purchaseTransition); finance = makeFinance(); },
    async inventoryOverview() { need(); return inventory.overview(); },
    async listInventoryMovements(before, ingredient) { need(); return inventory.movements(before, ingredient); },
    async listInventoryRecipes(ids) { need(); return inventory.approvals(ids); },
    async listInventoryExceptions() { need(); return clone(db.inventoryExceptions.slice(-50).reverse()); },
    async listSuppliers() { need(); return inventory.suppliers(); },
    async listPurchases() { need(); return inventory.purchases(); },
    async inventoryCommand(command, payload, id) { need(); return inventory.mutate(command, payload, id); },
    async financeOverview(from,to) { need(); return finance.overview(from,to); },
    async financeHistory(id) { need(); return finance.history(id); },
    async financeCommand(command,payload,id) { need(); return finance.mutate(command,payload,id); },

    async listProducts() { need(); await wait(); return clone([...db.products].sort((a, b) => a.sort - b.sort)); },
    async saveProduct(p) {
      need(); await wait();
      const name = String(p.name ?? '').trim();
      if (name.length < 2 || name.length > 80) fail('nome entre 2 e 80 caracteres');
      if (p.description && p.description.length > 600) fail('descrição até 600 caracteres');
      const cap = Number(p.capacity_units); if (!Number.isInteger(cap) || cap < 1 || cap > 20) fail('capacidade entre 1 e 20');
      if (p.id) {
        const found = product(p.id);
        Object.assign(found, { name, description: p.description || null, serves: p.serves || null, capacity_units: cap });
        if (Object.hasOwn(p, 'image_path')) found.image_path = p.image_path;
        return;
      }
      const slug = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      if (db.products.some((x) => x.slug === slug)) fail('já existe um produto com esse nome');
      db.products.push({ id: uid(), slug, name, description: p.description || null, image_path: p.image_path ?? null, serves: p.serves || null, capacity_units: cap, published: false, published_price_cents: null, published_at: null, sort: db.products.length, is_demo: true });
    },
    async setPublished(id, visible) { need(); await wait(); const p = product(id); if (visible && p.published_price_cents == null) fail('publique um preço antes de mostrar o produto'); p.published = visible; },

    async listIngredients() { need(); await wait(); return clone([...db.ingredients].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((i) => ({ ...i, used: db.items.some((it) => it.ingredient_id === i.id) }))); },
    async saveIngredient(i) {
      need(); await wait();
      const name = String(i.name ?? '').trim();
      if (name.length < 2 || name.length > 80) fail('nome entre 2 e 80 caracteres');
      if (!(i.purchase_qty > 0 && i.purchase_qty <= 1e6)) fail('quantidade comprada precisa ser maior que zero');
      if (!UNITS[i.purchase_unit]) fail('unidade inválida');
      if (!(Number.isInteger(i.purchase_cost_cents) && i.purchase_cost_cents >= 0 && i.purchase_cost_cents <= 1e8)) fail('custo inválido');
      if (db.ingredients.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.id !== i.id)) fail('já existe um ingrediente com esse nome');
      if (i.id) {
        const cur = db.ingredients.find((x) => x.id === i.id) || fail('ingrediente não encontrado');
        if (UNITS[cur.purchase_unit].dim !== UNITS[i.purchase_unit].dim
          && (inventory.hasRecords(i.id) || db.items.some((it) => it.ingredient_id === i.id))) fail('A unidade precisa continuar na mesma dimensão porque o ingrediente tem registros.');
        Object.assign(cur, { name, purchase_qty: i.purchase_qty, purchase_unit: i.purchase_unit, purchase_cost_cents: i.purchase_cost_cents });
      } else db.ingredients.push({ id: uid(), name, purchase_qty: i.purchase_qty, purchase_unit: i.purchase_unit, purchase_cost_cents: i.purchase_cost_cents, is_demo: true });
    },
    async deleteIngredient(id) {
      need(); await wait();
      if (inventory.hasRecords(id) || inventory.linked(id) || db.items.some((it) => it.ingredient_id === id)) fail('Ingrediente com registros não pode ser apagado.');
      db.ingredients = db.ingredients.filter((x) => x.id !== id);
    },

    async listRecipes(pid) { need(); await wait(); return clone(db.recipes.filter((r) => r.product_id === pid).sort((a, b) => b.version - a.version).map(recipeWithItems)); },
    async createRecipeVersion(pid, payload) {
      need(); await wait(); product(pid);
      const items = payload.items || [];
      if (items.length < 1 || items.length > 60) fail('ficha precisa de 1 a 60 ingredientes');
      if (!(payload.yieldUnits > 0)) fail('rendimento precisa ser maior que zero');
      if (!(payload.lossPct >= 0 && payload.lossPct < 1)) fail('perda precisa ser menor que 100%');
      if (!(payload.packagingCents >= 0) || !(payload.laborMinutes >= 0)) fail('embalagem e mão de obra não podem ser negativas');
      const seen = new Set();
      for (const it of items) {
        const ing = db.ingredients.find((g) => g.id === it.ingredientId) || fail('ingrediente inexistente');
        if (seen.has(ing.id)) fail('ingrediente repetido na ficha'); seen.add(ing.id);
        if (!(it.qty > 0)) fail(`quantidade de ${ing.name} precisa ser maior que zero`);
        if (!UNITS[it.unit] || UNITS[it.unit].dim !== UNITS[ing.purchase_unit].dim) fail(`ficha em ${it.unit} para ${ing.name}, comprado em ${ing.purchase_unit} (dimensões diferentes)`);
      }
      const version = Math.max(0, ...db.recipes.filter((r) => r.product_id === pid).map((r) => r.version)) + 1;
      const r = { id: uid(), product_id: pid, version, yield_units: payload.yieldUnits, loss_pct: payload.lossPct, packaging_cents: Math.round(payload.packagingCents), labor_minutes: payload.laborMinutes, notes: payload.notes || null, created_at: new Date().toISOString() };
      db.recipes.push(r);
      items.forEach((it) => db.items.push({ id: uid(), recipe_id: r.id, ingredient_id: it.ingredientId, qty: it.qty, unit: it.unit }));
      return { recipeId: r.id, version };
    },

    async getSettings() { need(); return clone(db.settings); },
    async saveSettings(settings) { need(); db.settings = validateCostSettings(settings); },
    async simulate(pid, opts) { need(); await wait(); return clone(simulate(pid, opts)); },
    async saveSimulation(pid, opts) {
      need(); await wait();
      const s = simulate(pid, opts);
      const row = { id: uid(), product_id: pid, recipe_id: s.recipeId, recipe_version: s.recipeVersion, inputs: s.inputs, cost_snapshot: s.costSnapshot, result: s.result, price_cents: Math.round(s.result.price * 100), created_at: new Date().toISOString() };
      db.sims.push(Object.freeze(row)); return row.id;
    },
    async listSimulations(pid) { need(); await wait(); return clone(db.sims.filter((s) => s.product_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12)); },
    async publishPrice(simId, expectedCents) {
      need(); await wait();
      const s = db.sims.find((x) => x.id === simId) || fail('simulação não encontrada');
      if (expectedCents !== s.price_cents) fail('confirmação não confere com o preço da simulação');
      const p = product(s.product_id);
      db.pubs.push({ product_id: p.id, simulation_id: s.id, old_price_cents: p.published_price_cents, new_price_cents: s.price_cents, created_at: new Date().toISOString() });
      p.published_price_cents = s.price_cents; p.published_at = new Date().toISOString();
    },

    async listOrders() { need(); await wait(); return clone([...db.orders].sort((a, b) => a.event_date.localeCompare(b.event_date))); },
    async findCustomersByPhone(raw) {
      need();
      const phone = normalizePhone(raw);
      if (raw?.length > 40 || !/^[1-9]\d{9,10}$/.test(phone ?? '')) fail('Informe um telefone com DDD.');
      const matches = db.orders.map((order) => order.customer).filter((customer) => normalizePhone(customer.phone) === phone);
      return clone([...new Map(matches.map((customer) => [customer.id, customer])).values()].slice(0, 25));
    },
    async rotateManualTracking(id) {
      need();
      const order = db.orders.find((entry) => entry.id === id && entry.source === 'painel');
      if (!order) fail('Encomenda manual não encontrada.');
      const secret = Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('');
      db.events.push({ order_id: id, from_status: order.status, to_status: order.status,
        note: 'Chave de acompanhamento gerada.', created_at: new Date().toISOString() });
      return { code: order.public_code, secret };
    },
    async listReportOrders(from, to) {
      need();
      return clone(db.orders.filter((order) => {
        const day = businessDay(new Date(order.created_at));
        return day >= from && day <= to;
      }).map(({ created_at, status, quoted_total_cents, source, fulfillment, customer, items }) => ({
        created_at, status, quoted_total_cents, source, fulfillment, customer_id: customer.id,
        items: items.map(({ product_id, product_name, qty }) => ({ product_id, product_name, qty })),
      })));
    },
    async salesSummary(from, to) { return salesMetrics(await this.listReportOrders(from, to)); },
    // R3: clientes (cadastro derivado das encomendas da demo), unificação, anonimização, fatores, prontidão
    async searchCustomers(q) {
      need(); await wait();
      const term = String(q ?? '').toLowerCase().replace(/\D/g, '') || String(q ?? '').toLowerCase().trim();
      return clone(demoCustomers().filter((c) => !term || c.phone.includes(term) || c.name.toLowerCase().includes(term)).slice(0, 50));
    },
    async mergeCustomers(keep, merge, reason) {
      need(); await wait();
      if (!keep || !merge || keep === merge) fail('Escolha dois cadastros diferentes.');
      if (String(reason ?? '').trim().length < 3) fail('Informe o motivo da unificação.');
      const k = demoCustomers().find((c) => c.id === keep), m = demoCustomers().find((c) => c.id === merge);
      if (!k || !m || k.merged_into || m.merged_into) fail('Cadastro já unificado.');
      db.customerMeta[merge] = { ...(db.customerMeta[merge] || {}), merged_into: keep };
      return { kept: keep, merged: merge, orders: m.orders };
    },
    async anonymizeCustomer(id, reason) {
      need(); await wait();
      if (String(reason ?? '').trim().length < 3) fail('Informe o motivo.');
      const c = demoCustomers().find((x) => x.id === id) || fail('Cliente não encontrado.');
      if (c.anonymized_at) fail('Cliente já anonimizado.');
      const ids = [id, ...demoCustomers().filter((x) => x.merged_into === id).map((x) => x.id)];
      const orders = db.orders.filter((o) => ids.includes(customerKey(o.customer)));
      if (orders.some((o) => !['entregue', 'cancelado'].includes(o.status))) fail('Há encomenda em andamento para este cliente.');
      for (const o of orders) { o.customer = { name: 'Cliente anonimizado', phone: '0000000000', email: null, _key: customerKey(o.customer) }; o.notes = null; if (o.fulfillment === 'entrega') o.address = 'Endereço removido (anonimização)'; for (const i of o.items) i.customization = null; }
      for (const k of ids) db.customerMeta[k] = { ...(db.customerMeta[k] || {}), anonymized_at: new Date().toISOString() };
      return { customers: ids.length, orders: orders.length };
    },
    async privacyCandidates(months) {
      need(); await wait();
      if (!(months >= 6 && months <= 120)) fail('Informe de 6 a 120 meses.');
      const limit = iso(addDays(-30 * months));
      return clone(demoCustomers().filter((c) => !c.merged_into && !c.anonymized_at && c.lastOrder < limit && !c.open)
        .map((c) => ({ customerId: c.id, lastOrder: c.lastOrder, orders: c.orders })));
    },
    async listAllOptions() { need(); await wait(); return clone(db.options.map((o) => ({ production_factor: 1, needs_review: false, ...o }))); },
    async saveOptionFactor(id, factor, needsReview) {
      need(); await wait();
      if (!(factor > 0 && factor <= 10)) fail('Fator entre 0,01 e 10.');
      const o = db.options.find((x) => x.id === id) || fail('Opção não encontrada.');
      Object.assign(o, { production_factor: factor, needs_review: !!needsReview });
    },
    async inventoryReadiness() { need(); await wait(); return []; },
    async listOrderOptions() {
      need();
      return clone(db.options.filter((option) => option.active).sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)));
    },
    async createOrder(payload) {
      need();
      const sorted = (value) => value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value;
      const signature = JSON.stringify(payload, (_, value) => sorted(value));
      if (!payload || Array.isArray(payload) || typeof payload !== 'object' || new TextEncoder().encode(signature).length > 16000) fail('pedido inválido');
      if (typeof payload.idempotencyKey !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(payload.idempotencyKey)) fail('chave do pedido inválida');
      const key = payload.idempotencyKey.toLowerCase();
      const old = db.manualAttempts.get(key);
      const reply = (order, duplicate) => ({ code: order.public_code, status: order.status, date: order.event_date, duplicate });
      if (old) {
        if (old.signature !== signature) fail('esta chave de pedido já foi usada com outros dados');
        return reply(old.order, true);
      }
      const field = (obj, key, max) => {
        const raw = obj[key];
        if (raw != null && typeof raw !== 'string') fail('campo de texto inválido');
        const value = raw?.trim() || null;
        if (value && Array.from(value).length > max) fail('campo de texto muito longo');
        return value;
      };
      const name = field(payload, 'name', 120);
      if (!name || Array.from(name).length < 2) fail('informe o nome do cliente');
      const phone = normalizePhone(field(payload, 'phone', 40));
      if (!phone || !/^[1-9]\d{9,10}$/.test(phone)) fail('informe um telefone com DDD');
      const email = field(payload, 'email', 254);
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('e-mail inválido');
      let customer = { id: uid(), name, phone, email };
      if (payload.customerId != null) {
        customer = db.orders.find((order) => order.customer.id === payload.customerId)?.customer;
        if (!customer || normalizePhone(customer.phone) !== phone || customer.name.trim().toLowerCase() !== name.toLowerCase()
            || (customer.email?.trim().toLowerCase() || null) !== (email?.toLowerCase() || null)) fail('cliente selecionado não corresponde aos contatos informados');
      }
      const { date, fulfillment, quotedTotalCents, items } = payload;
      const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
      const after = (days) => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < after(2) || date > after(60)
          || !Number.isFinite(Date.parse(date)) || iso(new Date(date)) !== date) fail('escolha uma data entre 2 e 60 dias a partir de hoje');
      if (!['retirada', 'entrega'].includes(fulfillment)) fail('escolha retirada ou entrega');
      const address = field(payload, 'address', 300);
      if (fulfillment === 'entrega' && !address) fail('informe o endereço de entrega');
      const notes = field(payload, 'notes', 1000);
      if (!Number.isInteger(quotedTotalCents) || quotedTotalCents < 0 || quotedTotalCents > 10000000) fail('valor do orçamento inválido');
      if (!Array.isArray(items) || items.length < 1 || items.length > 10) fail('escolha de 1 a 10 itens');
      const lines = items.map((item) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) fail('item inválido');
        const p = product(item.productId);
        if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 5) fail('quantidade entre 1 e 5');
        const ids = item.options === undefined ? [] : item.options;
        if (!Array.isArray(ids) || ids.length > 6 || new Set(ids).size !== ids.length) fail('opção inválida ou repetida');
        const options = db.options.filter((option) => option.active && option.product_id === p.id && ids.includes(option.id));
        const uniqueKinds = options.filter((option) => ['tamanho', 'recheio', 'cobertura'].includes(option.kind)).map((option) => option.kind);
        if (options.length !== ids.length || new Set(uniqueKinds).size !== uniqueKinds.length) fail('opção inválida para este produto');
        return {
          id: uid(), product_id: p.id, product_name: p.name, qty: item.qty, unit_price_cents: p.published_price_cents,
          options_snapshot: options.map(({ id, label, kind, extra_cents }) => ({ id, label, kind, extraCents: extra_cents })),
          option_ids: ids.slice(), extra_cents: options.reduce((sum, option) => sum + option.extra_cents, 0),
          capacity_units: (p.capacity_units + options.reduce((sum, option) => sum + option.capacity_extra, 0)) * item.qty,
          customization: field(item, 'customization', 300),
        };
      });
      const units = lines.reduce((sum, line) => sum + line.capacity_units, 0);
      const capacity = db.capacity.find((entry) => entry.day === date);
      if (!capacity || capacity.used_units + units > capacity.capacity_units) fail('sem disponibilidade para esta data');
      let code;
      do { code = 'MR-' + uid().slice(0, 6).toUpperCase(); } while (db.orders.some((order) => order.public_code === code));
      const order = {
        id: uid(), public_code: code, source: 'painel', status: 'solicitado', capacity_reserved: false,
        event_date: date, fulfillment, address: fulfillment === 'entrega' ? address : null, notes, created_at: new Date().toISOString(),
        capacity_units: units, customer, items: lines,
      };
      db.orders.push(order);
      db.events.push({ order_id: order.id, to_status: 'solicitado', note: 'pedido feito pelo painel', created_at: new Date().toISOString() });
      recordQuote(order, quotedTotalCents);
      db.manualAttempts.set(key, { signature, order });
      return reply(order, false);
    },
    async quoteOrder(id, cents) {
      need(); await wait();
      if (!(Number.isInteger(cents) && cents >= 0 && cents <= 1e7)) fail('valor do orçamento inválido');
      const o = db.orders.find((x) => x.id === id) || fail('encomenda não encontrada');
      if (!['solicitado', 'orcado'].includes(o.status)) fail('só dá para orçar encomendas solicitadas ou já orçadas');
      recordQuote(o, cents);
    },
    async setOrderStatus(id, status) {
      need(); await wait();
      const o = db.orders.find((x) => x.id === id) || fail('encomenda não encontrada');
      if (!(TRANSITIONS[o.status] || []).includes(status)) fail(`mudança de ${o.status} para ${status} não é permitida`);
      const transition = () => {
        try { inventory.transition(o,status,() => finance.transition('orders',o,status)); }
        catch (err) {
          if (['confirmado','em_producao'].includes(status) && /^(Estoque elegível|Falta ficha|Revise ficha|Ingrediente inativo)/.test(err.message)) {
            db.inventoryExceptions.push({ order_id:o.id,requested_status:status,detail:err.message,created_at:new Date().toISOString() });
          }
          throw err;
        }
      };
      if (status === 'confirmado') {
        if (o.quoted_total_cents == null) fail('envie o orçamento antes de confirmar');
        const c = db.capacity.find((x) => x.day === o.event_date);
        if (!c || c.used_units + o.capacity_units > c.capacity_units) fail(`sem capacidade em ${o.event_date} para confirmar`);
        transition();
        c.used_units += o.capacity_units; o.capacity_reserved = true;
      } else if (status === 'cancelado' && o.capacity_reserved && o.status === 'confirmado') {
        transition();
        const c = db.capacity.find((x) => x.day === o.event_date); if (c) c.used_units -= o.capacity_units; o.capacity_reserved = false;
      } else transition();
      db.events.push({ order_id: id, from_status: o.status, to_status: status, note: null, created_at: new Date().toISOString() });
      o.status = status;
    },

    async listCapacity(from, to) { need(); await wait(); return clone(db.capacity.filter((c) => c.day >= from && c.day <= to)); },
    async setCapacity(day, units) {
      need(); await wait();
      if (!(Number.isInteger(units) && units >= 0 && units <= 200)) fail('capacidade entre 0 e 200');
      let c = db.capacity.find((x) => x.day === day);
      if (c && units < c.used_units) fail(`já há ${c.used_units} unidade(s) confirmada(s) neste dia`);
      if (!c) { c = { day, capacity_units: 0, used_units: 0 }; db.capacity.push(c); }
      c.capacity_units = units;
    },
  };
}
