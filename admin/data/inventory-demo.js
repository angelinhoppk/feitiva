import { UNITS } from '../../lib/pricing.js';

const qty = (value) => {
  if (typeof value !== 'number' || !/^\d{1,10}(\.\d{1,6})?$/.test(String(value))) throw new Error('Quantidade inválida.');
  const [whole, part = ''] = String(value).split('.');
  return Number(whole) * 1e6 + Number(part.padEnd(6, '0'));
};
const apportioned = (cents, numerator, denominator) => {
  const n = BigInt(cents) * BigInt(numerator), d = BigInt(denominator);
  return Number((2n * n + d) / (2n * d));
};
const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const uid = () => crypto.randomUUID();
const assert = (valid, message) => { if (!valid) throw new Error(message); };
const money = (cents) => {
  assert(Number.isInteger(cents) && cents >= 0 && cents <= 1e8, 'Valor em centavos inválido.');
  return cents;
};
const dateOk = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;
const lotOrder = (a, b) => (a.expires || '9999').localeCompare(b.expires || '9999') || a.acquired.localeCompare(b.acquired) || a.id.localeCompare(b.id);
const keyOrder = (_, value) => value && typeof value === 'object' && !Array.isArray(value)
  ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]])) : value;

export function createInventoryDemo(db, onPurchaseTransition) {
  let state = { profiles: {}, suppliers: [], purchases: [], batches: [], movements: [], requests: {}, approvals: {}, requirements: {}, allocations: {}, enabledAt: null };
  const ingredient = (id) => db.ingredients.find((i) => i.id === id);
  const base = (unit) => Object.keys(UNITS).find((key) => UNITS[key].toBase === 1 && UNITS[key].dim === UNITS[unit]?.dim);
  function convert(id, amount, unit) {
    const converted = qty(amount) * (UNITS[unit]?.toBase ?? NaN);
    assert(ingredient(id) && base(unit) === base(ingredient(id).purchase_unit) && Number.isSafeInteger(converted)
      && converted > 0 && converted <= 1e15, 'Quantidade ou unidade incompatível para o ingrediente.');
    return converted;
  }

  function move(s, b, kind, physical, reserved, cents, reason, reference_type, reference_id, reverses_id = null) {
    b.remaining_qty += physical;
    b.reserved_qty += reserved;
    b.remaining_cents += cents;
    assert(b.remaining_qty >= b.reserved_qty && b.reserved_qty >= 0 && b.remaining_qty <= b.initial_qty
      && b.remaining_cents >= 0 && b.remaining_cents <= b.initial_cents, 'Saldo do lote insuficiente.');
    s.movements.push({ id: s.movements.length + 1, ingredient_id: b.ingredient_id, batch_id: b.id,
      kind, physical_delta: physical / 1e6, reserved_delta: reserved / 1e6, cost_delta_cents: cents,
      reason, reference_type, reference_id, reverses_id, actor: 'demo', created_at: new Date().toISOString() });
  }

  function intake(s, p, quantity, cents, reference, purchase, line) {
    assert(p.batchCode?.trim() && p.batchCode.length <= 80 && dateOk(p.date) && p.date <= day()
      && (!p.expires || (dateOk(p.expires) && p.expires >= p.date)), 'Lote ou data inválida.');
    assert(!line || !s.batches.some((b) => b.purchase_item_id === line.id && b.acquired === p.date
      && b.batch_code.toLowerCase() === p.batchCode.trim().toLowerCase()), 'Este lote já foi recebido para o item nesta data.');
    const b = { id: uid(), ingredient_id: p.ingredientId, purchase_item_id: line?.id || null, supplier_id: purchase?.supplier_id || null,
      batch_code: p.batchCode.trim(), acquired: p.date, expires: p.expires || null, initial_qty: quantity, initial_cents: cents,
      remaining_qty: 0, reserved_qty: 0, remaining_cents: 0 };
    move(s, b, purchase ? 'receipt' : 'adjustment', quantity, 0, cents, purchase ? 'Recebimento de compra' : p.reason,
      purchase ? 'purchase' : 'adjustment', reference);
    s.batches.push(b);
    return b.id;
  }

  function savePurchase(s, p) {
    const old = s.purchases.find((row) => row.id === p.id);
    assert(!old || old.status === 'draft', 'Somente rascunhos podem ser editados.');
    assert(s.suppliers.some((row) => row.id === p.supplierId && row.active), 'Escolha um fornecedor ativo.');
    assert(dateOk(p.date) && p.date <= day() && (!p.expected || (dateOk(p.expected) && p.expected >= p.date)), 'Data da compra inválida.');
    assert(p.items?.length > 0 && p.items.length <= 50, 'Informe de 1 a 50 itens da compra.');
    const freight = money(p.freightCents), expenses = money(p.expensesCents), discount = money(p.discountCents);
    const rows = p.items.map((line) => {
      assert(s.profiles[line.ingredientId]?.active !== false && line.quantity <= 1e6 && money(line.unitCents) > 0, 'Ingrediente ou custo inválido.');
      return { id: uid(), ingredient_id: line.ingredientId, unit: line.unit, quantity: line.quantity,
        base_quantity: convert(line.ingredientId, line.quantity, line.unit), unit_cents: line.unitCents,
        subtotal: apportioned(line.unitCents, qty(line.quantity), 1e6), received_quantity: 0, received_cents: 0 };
    });
    const subtotal = rows.reduce((sum, row) => sum + row.subtotal, 0), total = subtotal + freight + expenses - discount;
    assert(subtotal > 0 && discount <= subtotal && total > 0, 'Total ou desconto da compra inválido.');
    let running = 0, allocated = 0;
    for (const row of rows) {
      running += row.subtotal;
      const next = apportioned(total, running, subtotal);
      row.allocated_cents = next - allocated;
      allocated = next;
    }
    const purchase = { id: old?.id || p.id || uid(), supplier_id: p.supplierId, purchase_date: p.date, expected_date: p.expected || null,
      terms: p.terms, freight_cents: freight, expenses_cents: expenses, discount_cents: discount, total_cents: total, status: 'draft', items: rows };
    if (old) Object.assign(old, purchase); else s.purchases.push(purchase);
    return purchase.id;
  }

  function purchaseTransition(s, command, p) {
    const purchase = s.purchases.find((row) => row.id === p.id);
    assert(purchase, 'Compra não encontrada.');
    if (command === 'order_purchase') {
      assert(purchase.status === 'draft' && s.suppliers.some((row) => row.id === purchase.supplier_id && row.active), 'Compra ou fornecedor indisponível.');
      purchase.status = 'ordered';
    } else if (command === 'cancel_purchase') {
      assert(['draft', 'ordered', 'partial'].includes(purchase.status), 'Transição da compra não permitida.');
      purchase.status = 'cancelled';
    } else {
      assert(['ordered', 'partial'].includes(purchase.status) && p.date >= purchase.purchase_date, 'Compra indisponível para recebimento.');
      assert(p.items?.length > 0 && p.items.length <= 50, 'Informe de 1 a 50 lotes recebidos.');
      for (const entry of p.items) {
        const line = purchase.items.find((row) => row.id === entry.itemId);
        assert(line, 'Item da compra não encontrado.');
        const quantity = convert(line.ingredient_id, entry.quantity, entry.unit);
        assert(quantity <= line.base_quantity - line.received_quantity, 'Recebimento excede a quantidade pendente.');
        const cents = apportioned(line.allocated_cents, line.received_quantity + quantity, line.base_quantity) - line.received_cents;
        intake(s, { ...entry, date: p.date, ingredientId: line.ingredient_id }, quantity, cents, purchase.id, purchase, line);
        line.received_quantity += quantity;
        line.received_cents += cents;
      }
      purchase.status = purchase.items.some((row) => row.received_quantity < row.base_quantity) ? 'partial' : 'received';
    }
    return purchase.id;
  }

  function apply(s, command, p, ref) {
    if (command === 'profile') {
      assert(ingredient(p.ingredientId) && qty(p.target) >= qty(p.minimum)
        && (!p.supplierId || s.suppliers.some((row) => row.id === p.supplierId)), 'Configuração de estoque inválida.');
      const sku = p.sku?.trim().toUpperCase() || null;
      assert(!sku || !Object.entries(s.profiles).some(([id, profile]) => id !== p.ingredientId && profile.sku === sku), 'SKU já cadastrado.');
      s.profiles[p.ingredientId] = { sku, category: p.category, minimum: p.minimum, target: p.target,
        supplier_id: p.supplierId, location: p.location, notes: p.notes, active: p.active };
      return p.ingredientId;
    }
    if (command === 'supplier') {
      assert(p.name?.trim().length >= 2 && p.name.length <= 120 && Number.isInteger(p.leadDays) && p.leadDays >= 0 && p.leadDays <= 365
        && (!p.tax_id || /^(\d{11}|\d{14})$/.test(p.tax_id)) && (!p.email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email))
        && (p.ingredients || []).every(ingredient), 'Dados do fornecedor inválidos.');
      const row = { ...p, id: p.id || uid(), lead_days: p.leadDays };
      const old = s.suppliers.find((supplier) => supplier.id === row.id);
      if (old) Object.assign(old, row); else s.suppliers.push(row);
      return row.id;
    }
    if (command === 'purchase') return savePurchase(s, p);
    if (['order_purchase', 'cancel_purchase', 'receive'].includes(command)) return purchaseTransition(s, command, p);
    if (command === 'intake') {
      assert(p.reason?.trim() && p.reason.length <= 300, 'Informe o motivo.');
      return intake(s, p, convert(p.ingredientId, p.quantity, p.unit), money(p.totalCents), ref);
    }
    if (command === 'remove') {
      const b = s.batches.find((row) => row.id === p.batchId);
      assert(b && ['adjustment', 'waste', 'expiry', 'return'].includes(p.kind) && p.reason?.trim() && p.reason.length <= 300, 'Tipo ou motivo da baixa inválido.');
      assert(p.kind !== 'expiry' || (b.expires && b.expires < day()), 'Somente lotes vencidos podem ter baixa por vencimento.');
      const amount = convert(b.ingredient_id, p.quantity, p.unit);
      assert(amount <= b.remaining_qty - b.reserved_qty, 'Saldo não reservado insuficiente.');
      move(s, b, p.kind, -amount, 0, -apportioned(b.remaining_cents, amount, b.remaining_qty), p.reason, 'adjustment', ref);
      return b.id;
    }
    if (command === 'reverse') {
      const m = s.movements.find((row) => row.id === p.movementId);
      assert(m && ['adjustment', 'waste', 'expiry', 'return'].includes(m.kind)
        && p.reason?.trim() && p.reason.length <= 300 && !s.movements.some((row) => row.reverses_id === m.id), 'Movimento indisponível para estorno.');
      const b = s.batches.find((row) => row.id === m.batch_id);
      move(s, b, 'reversal', -Math.round(m.physical_delta * 1e6), 0, -m.cost_delta_cents, p.reason, 'movement', ref, m.id);
      return b.id;
    }
    if (command === 'disable_orders') {
      assert(s.enabledAt, 'A integração com encomendas já está desativada.');
      assert(String(p.reason ?? '').trim(), 'Informe o motivo da desativação.');
      for (const b of s.batches) b.reserved_qty = 0;
      for (const k of Object.keys(s.allocations || {})) delete s.allocations[k];
      s.enabledAt = null;
      return null;
    }
    if (command === 'enable_orders') {
      assert(!s.enabledAt, 'A integração com encomendas já está ativa.');
      s.enabledAt = new Date().toISOString();
      return null;
    }
    if (command === 'approve_recipe') {
      const order = db.orders.find((o) => o.items.some((item) => item.id === p.orderItemId));
      const item = order?.items.find((i) => i.id === p.orderItemId);
      const recipe = db.recipes.find((r) => r.id === p.recipeId && r.product_id === item?.product_id);
      assert(s.enabledAt && order?.created_at >= s.enabledAt && ['solicitado', 'orcado'].includes(order.status) && recipe
        && qty(p.unitsPerItem) > 0 && p.unitsPerItem <= 100, 'Ficha ou item indisponível para revisão.');
      s.approvals[item.id] = { recipeId: recipe.id, unitsPerItem: p.unitsPerItem };
      return item.id;
    }
    throw new Error('Operação de estoque desconhecida.');
  }

  function reserve(s, order, useDay) {
    const allocations = [];
    for (const [id, required] of Object.entries(s.requirements[order.id]).sort()) {
      let needed = required;
      const eligible = s.batches.filter((b) => b.ingredient_id === id && (!b.expires || b.expires >= useDay)
        && b.remaining_qty > b.reserved_qty && (b.initial_cents > 0 || b.purchase_item_id)).sort(lotOrder);
      for (const b of eligible) {
        const delta = Math.min(needed, b.remaining_qty - b.reserved_qty);
        move(s, b, 'reserve', 0, delta, 0, 'Reserva de encomenda', 'order', order.id);
        allocations.push([b.id, delta]);
        needed -= delta;
        if (!needed) break;
      }
      assert(!needed, `Estoque elegível insuficiente para ${ingredient(id).name}.`);
    }
    s.allocations[order.id] = allocations;
  }

  function release(s, order, consume = false) {
    for (const [id, amount] of s.allocations[order.id] || []) {
      const b = s.batches.find((row) => row.id === id);
      move(s, b, consume ? 'consume' : 'release', consume ? -amount : 0, -amount,
        consume ? -apportioned(b.remaining_cents, amount, b.remaining_qty) : 0,
        consume ? 'Início da produção' : 'Liberação de reserva', 'order', order.id);
    }
    delete s.allocations[order.id];
  }

  return {
    hasRecords(id) {
      return id in state.profiles || state.batches.some((b) => b.ingredient_id === id)
        || state.purchases.some((p) => p.items.some((i) => i.ingredient_id === id));
    },
    linked(id) { return state.suppliers.some((s) => s.ingredients.includes(id)); },
    mutate(command, payload, id) {
      assert(typeof id === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id), 'Chave de operação inválida.');
      const signature = JSON.stringify({ command, payload }, keyOrder), previous = state.requests[id];
      if (previous) {
        assert(previous.signature === signature, 'Chave de operação já usada com outros dados.');
        return { id: previous.id };
      }
      const next = structuredClone(state);
      const resultId = apply(next, command, payload, id);
      next.requests[id] = { signature, id: resultId };
      if (['order_purchase','cancel_purchase'].includes(command)) {
        const purchase = next.purchases.find((p) => p.id === resultId);
        onPurchaseTransition(purchase, purchase.status);
      }
      state = next;
      return { id: resultId };
    },
    suppliers() { return structuredClone(state.suppliers); },
    movements(before, ingredient) {
      return structuredClone(state.movements.filter((m) => (!before || m.id < before) && (!ingredient || m.ingredient_id === ingredient)).slice(-100).reverse());
    },
    costMovements() { return state.movements.filter((m) => m.kind === 'consume'); },
    approvals(ids) {
      return ids.filter((id) => state.approvals[id]).map((id) => ({ order_item_id: id,
        recipe_id: state.approvals[id].recipeId, units_per_item: state.approvals[id].unitsPerItem }));
    },
    purchases() {
      return state.purchases.map((p) => ({ ...p, items: p.items.map((row) =>
        ({ ...row, received_quantity: row.received_quantity / 1e6, base_quantity: row.base_quantity / 1e6 })) }));
    },
    overview() {
      const today = day();
      return { today, timezone: 'America/Sao_Paulo', enabledAt: state.enabledAt, movements: this.movements(),
        batches: state.batches.filter((b) => b.remaining_qty > 0).sort(lotOrder)
          .map((b) => ({ ...b, initial_qty: b.initial_qty / 1e6, remaining_qty: b.remaining_qty / 1e6, reserved_qty: b.reserved_qty / 1e6 })),
        stock: db.ingredients.map((i) => {
          const lots = state.batches.filter((b) => b.ingredient_id === i.id);
          return { ...i, active: true, ...state.profiles[i.id], base_unit: base(i.purchase_unit),
            physical: lots.reduce((sum, b) => sum + b.remaining_qty, 0) / 1e6,
            reserved: lots.reduce((sum, b) => sum + b.reserved_qty, 0) / 1e6,
            available: lots.reduce((sum, b) => sum + (b.expires && b.expires < today ? 0 : b.remaining_qty - b.reserved_qty), 0) / 1e6,
            valuation_cents: lots.reduce((sum, b) => sum + b.remaining_cents, 0),
            missing_cost: lots.some((b) => b.remaining_qty > 0 && b.initial_cents === 0 && !b.purchase_item_id),
            last_purchase: lots.filter((b) => b.purchase_item_id).map((b) => b.acquired).sort().at(-1) };
        }) };
    },
    transition(order, status, after) {
      if (!state.enabledAt || !order.created_at || order.created_at < state.enabledAt || !['confirmado', 'em_producao', 'cancelado'].includes(status)) {
        after();
        return;
      }
      const next = structuredClone(state);
      if (status === 'confirmado') {
        const totals = {};
        for (const item of order.items) {
          const approved = next.approvals[item.id];
          assert(approved || (!item.customization && !item.option_ids?.length), `Revise ficha e quantidade de produção de ${item.product_name} devido à personalização.`);
          const recipe = approved ? db.recipes.find((r) => r.id === approved.recipeId)
            : db.recipes.filter((r) => r.product_id === item.product_id).sort((a, b) => b.version - a.version)[0];
          const lines = db.items.filter((i) => i.recipe_id === recipe?.id);
          assert(lines.length, `Falta ficha técnica para ${item.product_name}.`);
          for (const line of lines) {
            const id = line.ingredient_id;
            assert(next.profiles[id]?.active !== false && base(line.unit) === base(ingredient(id).purchase_unit), 'Ingrediente inativo ou unidade incompatível.');
            totals[id] = (totals[id] || 0) + (line.qty * UNITS[line.unit].toBase * item.qty * (approved?.unitsPerItem || 1)) / (recipe.yield_units * (1 - recipe.loss_pct));
          }
        }
        next.requirements[order.id] = Object.fromEntries(Object.entries(totals).map(([id, need]) => [id, Math.ceil(Number((need * 1e6).toFixed(6)))]));
        reserve(next, order, [day(), order.event_date].sort().at(-1));
      } else if (status === 'em_producao') {
        release(next, order);
        reserve(next, order, day());
        release(next, order, true);
      } else release(next, order);
      after();
      state = next;
    },
  };
}
