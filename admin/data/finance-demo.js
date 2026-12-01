import { UNITS } from '../../lib/pricing.js';

const key = () => crypto.randomUUID();
const assert = (valid, message) => { if (!valid) throw new Error(message); };
const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dateOk = (date) => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
const month = (date) => date.slice(0,7) + '-01';
const shift = (date, n) => {
  const source = new Date(date), first = new Date(Date.UTC(source.getUTCFullYear(),source.getUTCMonth()+n,1));
  const last = new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  first.setUTCDate(Math.min(source.getUTCDate(),last));
  return first.toISOString().slice(0,10);
};
const offset = (date,n) => new Date(Date.parse(date)+n*86400000).toISOString().slice(0,10);
const sum = (rows, field) => rows.reduce((total,row) => total + row[field],0);
const cents = (value, max = 1e12) => {
  assert(Number.isSafeInteger(value) && value >= 0 && value <= max,'Valor em centavos inválido.');
  return value;
};
const text = (value, max, min = 1) => {
  assert(typeof value === 'string' && value.trim().length >= min && value.trim().length <= max,'Texto inválido.');
  return value.trim();
};
const types = ['receivable','payable'];
const methods = ['pix','dinheiro','credito','debito','transferencia','outro'];
const signed = (direction) => direction === 'receivable' ? 1 : -1;

export function createFinanceDemo(db, inventoryData, approvals) {
  let state = {
    categories: [
      ['Vendas de produtos','receivable','orders'],['Ingredientes','payable','purchases'],['Entrega','receivable'],
      ...['Embalagens','Contas e serviços','Mão de obra','Marketing','Equipamentos','Transporte','Taxas de pagamento','Outras despesas'].map((n) => [n,'payable']),
    ].map(([name,direction,system_key]) => ({ id:key(), name, direction,system_key,active:true })),
    obligations: [], adjustments: [], transactions: [], costs: [], recurring: [], periods: [], requests: {},
  };
  const closed = (s) => Object.values(Object.fromEntries(s.periods.map((p) => [p.month,p]))).filter((p) => p.kind === 'close').map((p) => p.month).sort().at(-1);
  const open = (s,date) => {
    assert(dateOk(date) && date <= day() && date >= '2000-01-01','Informe uma data de lançamento válida, até hoje.');
    assert(!closed(s) || month(date)>closed(s),'O lançamento afetaria um período fechado.');
    return date;
  };
  const category = (s,id,type) => {
    assert(s.categories.some((c) => c.id===id && c.active && c.direction===type),'Escolha uma categoria ativa para este tipo de operação.');
    return id;
  };
  function balances(s, date) {
    return s.obligations.filter((o) => o.booked_date <= date).map((o) => {
      const events = s.adjustments.filter((a) => a.obligation_id === o.id && a.book_date <= date);
      const net = o.amount_cents + sum(events,'delta_cents');
      const paid = signed(o.direction) * sum(s.transactions.filter((t) => t.obligation_id===o.id && t.book_date<=date),'signed_cents');
      const cancelled = events.some((a) => a.kind==='cancel');
      const due = events.filter((a) => a.kind==='due').at(-1)?.new_due_date || o.due_date;
      return { ...o, due_date:due,net_cents:net,paid_cents:paid,outstanding_cents:Math.max(net-paid,0),credit_cents:Math.max(paid-net,0),cancelled,
        status: cancelled ? 'cancelled' : paid>=net ? 'settled' : due<date ? 'overdue' : paid>0 ? 'partial' : 'open' };
    }).sort((a,b) => a.due_date.localeCompare(b.due_date));
  }

  function account(s,id,date) {
    const row = balances(s,date).find((o) => o.id===id);
    assert(row,'Conta não encontrada.');
    assert(![...s.adjustments,...s.transactions].some((entry) => entry.obligation_id===id && entry.book_date>date),
      'Use uma data igual ou posterior ao último lançamento desta conta.');
    return row;
  }

  function addAccount(s,p) {
    const row = { id:key(), ...p };
    s.obligations.push(row);
    return row.id;
  }

  function report(s,from,to) {
    const cash = s.transactions.filter((t) => t.book_date<=to);
    const inRange = cash.filter((t) => t.book_date>=from && t.kind!=='opening');
    const obligations = balances(s,to < day() ? to : day());
    const pending = obligations.filter((o) => !o.cancelled);
    const incoming = (rows) => sum(rows.filter((t) => t.signed_cents>0),'signed_cents');
    const outgoing = (rows) => -sum(rows.filter((t) => t.signed_cents<0),'signed_cents');
    const net = (direction) => sum(inRange.filter((t) => s.categories.some((c) => c.id===t.category_id && c.direction===direction)),'signed_cents');
    const daily = [];
    for (let date=from;date<=to;date=offset(date,1)) {
      const current = inRange.filter((t) => t.book_date===date);
      const projected = (type) => sum(pending.filter((o) => o.due_date===date && o.direction===type),'outstanding_cents');
      daily.push({ day:date,inflows:incoming(current),outflows:outgoing(current),projected_in:projected('receivable'),projected_out:projected('payable') });
    }
    const monthly = new Map();
    for (const current of daily) {
      const id = month(current.day);
      if (!monthly.has(id)) monthly.set(id,{ month:id,inflows:0,outflows:0,projected_in:0,projected_out:0 });
      const row = monthly.get(id);
      for (const field of ['inflows','outflows','projected_in','projected_out']) row[field] += current[field];
    }
    const profit = s.costs.filter((p) => p.report_date>=from && p.report_date<=to).map((p) => {
      const due = obligations.find((o) => o.order_id===p.order_id);
      const revenue = due?.net_cents || 0;
      const hasEstimate = !due?.cancelled && p.ingredients_cents != null && p.packaging_cents != null && p.labor_cents != null;
      const gross = hasEstimate ? revenue-p.ingredients_cents-p.packaging_cents-p.labor_cents : null;
      const actual = inventoryData().filter((m) => m.kind==='consume' && m.reference_id===p.order_id
        && new Date(m.created_at).toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'})<=to);
      return { ...p, net_revenue_cents:revenue, net_reductions_cents:p.quote_cents-revenue,
        gross_estimate_cents:gross, contribution_cents:gross == null ? null : gross-p.fees_cents,
        operating_estimate_cents:gross == null ? null : gross-p.fees_cents-p.overhead_cents,
        actual_ingredient_cents:actual.length ? -sum(actual,'cost_delta_cents') : null };
    });
    return {
      cash: { has_opening:cash.some((t) => t.kind==='opening'),opening_balance:sum(cash.filter((t) => t.kind==='opening'||t.book_date<from),'signed_cents'),
        ending_balance:sum(cash,'signed_cents'),inflows:incoming(inRange),outflows:outgoing(inRange),net_income:net('receivable'),net_expenses:-net('payable') },
      obligations,daily,monthly:[...monthly.values()],profit,categories:s.categories,recurring:s.recurring,periods:[...s.periods].reverse(),
      lastClosed:closed(s) || null,today:day(),from,to,
      transactions:cash.filter((t) => t.book_date>=from).sort((a,b) => b.book_date.localeCompare(a.book_date)||b.id-a.id),
      totals:{ receivable:sum(pending.filter((o) => o.direction==='receivable'),'outstanding_cents'),
        payable:sum(pending.filter((o) => o.direction==='payable'),'outstanding_cents'),
        overdue:sum(pending.filter((o) => o.status==='overdue'),'outstanding_cents'),
        refunds_due:sum(obligations.filter((o) => o.direction==='receivable'),'credit_cents') },
      expenses:s.categories.filter((c) => c.direction==='payable' && inRange.some((t) => t.category_id===c.id))
        .map((c) => ({ name:c.name,net_cents:-sum(inRange.filter((t) => t.category_id===c.id),'signed_cents') })),
    };
  }

  function record(s, command, p) {
    const date = open(s,p.date), note = text(p.note,300), reversed = (id) => s.transactions.some((t) => t.parent_id===id && t.kind==='reversal');
    const amount = command==='reversal' ? null : cents(p.amountCents);
    let delta, obligation = null, cat = null, parent, method = p.method;
    assert(command==='opening' || command==='reversal' || (amount>0 && methods.includes(method)),'Valor ou forma de pagamento inválida.');
    if (command==='opening') {
      assert(types.includes(p.direction) && !s.transactions.some((t) => t.kind==='opening'||t.book_date<date),
        'O saldo inicial deve ser único e anteceder os movimentos de caixa.');
      delta = signed(p.direction)*amount;
      method = null;
    } else if (command==='manual') {
      cat = category(s,p.categoryId,p.direction);
      delta = signed(p.direction)*amount;
    } else if (command==='payment') {
      const row = account(s,p.obligationId,date);
      assert(!row.cancelled && amount<=row.outstanding_cents,'Pagamento excede o saldo em aberto.');
      obligation = row.id; cat = row.category_id; delta = signed(row.direction)*amount;
    } else {
      parent = s.transactions.find((t) => t.id===p.transactionId);
      assert(parent && date>=parent.book_date && !reversed(parent.id),'Movimento já estornado ou data anterior ao lançamento.');
      obligation = parent.obligation_id; cat = parent.category_id;
      if (obligation) account(s,obligation,date);
      const refunded = -Math.sign(parent.signed_cents)*sum(s.transactions.filter((t) => t.parent_id===parent.id&&t.kind==='refund'&&!reversed(t.id)),'signed_cents');
      if (command==='refund') {
        assert(parent.kind==='payment' && amount<=Math.abs(parent.signed_cents)-refunded,'Reembolso excede o pagamento elegível.');
        delta = -Math.sign(parent.signed_cents)*amount;
      } else {
        assert(['payment','manual','refund'].includes(parent.kind) && !refunded,'Movimento indisponível para estorno.');
        delta = -parent.signed_cents; method = parent.method;
      }
    }
    assert(command==='opening' || !s.transactions.some((t) => t.kind==='opening' && t.book_date>date),'O movimento não pode anteceder o saldo inicial.');
    const id = s.transactions.length+1;
    s.transactions.push({ id,kind:command,book_date:date,signed_cents:delta,obligation_id:obligation,category_id:cat,
      note,method,parent_id:parent?.id || null,reference:p.reference ? text(p.reference,120) : null,actor:'demo' });
    return { transactionId:id };
  }

  function apply(s, command, p) {
    if (['payment','refund','reversal','opening','manual'].includes(command)) return record(s,command,p);
    if (['discount','adjustment','cancel','due'].includes(command)) {
      const date = open(s,p.date), o = account(s,p.obligationId,date), note = text(p.note,300);
      assert(!o.cancelled,'Conta cancelada.');
      let delta = -o.net_cents;
      if (command==='cancel') assert(!o.order_id&&!o.purchase_id,'Cancele pelo fluxo da encomenda ou compra.');
      else if (command==='due') {
        assert(dateOk(p.due)&&p.due>=date&&o.outstanding_cents>0,'Vencimento ou saldo inválido.');
        delta = 0;
      } else {
        delta = cents(p.amountCents)*(command==='discount'||p.sign==='decrease' ? -1 : 1);
        assert(delta!==0 && o.net_cents+delta>=0 && o.net_cents+delta<=1e12,'Ajuste excede o valor da conta.');
      }
      s.adjustments.push({ obligation_id:o.id,book_date:date,kind:command,delta_cents:delta,reason:note,new_due_date:p.due });
      return { id:o.id };
    }
    if (command==='category') {
      const name = text(p.name,80,2), id = p.id || key(), old = s.categories.find((c) => c.id===id);
      assert(types.includes(p.direction) && typeof p.active==='boolean' && (!old||old.direction===p.direction)
        && (!old?.system_key||p.active) && !s.categories.some((c) => c.id!==id && c.direction===p.direction && c.name.toLowerCase()===name.toLowerCase()),
      'Categoria inválida, duplicada ou usada pela integração.');
      const row = { id,name,direction:p.direction,active:p.active };
      if (old) Object.assign(old,row); else s.categories.push(row);
      return { id };
    }
    if (command==='expense') {
      const date = open(s,p.date), count = cents(p.installments,36), amount = cents(p.amountCents);
      const label = text(p.description,180,2), cat = category(s,p.categoryId,'payable'), id = key();
      assert(dateOk(p.due) && p.due>=date && count>0 && amount>=count,'Dados de despesa ou parcelas inválidos.');
      for (let i=0;i<count;i++) addAccount(s,{ direction:'payable',category_id:cat,description:count>1 ? `${label.slice(0,165)} (${i+1}/${count})` : label,
        amount_cents:Math.floor(amount/count)+(i<amount%count?1:0), booked_date:date,due_date:shift(p.due,i),
        supplier_id:p.supplierId,installment_group:id,installment_index:i+1 });
      return { id };
    }
    if (command==='adopt_order') {
      const order = db.orders.find((o) => o.id===p.orderId);
      const date = open(s,p.date);
      assert(order && ['confirmado','em_producao','pronto','entregue'].includes(order.status) && order.quoted_total_cents>0
        && dateOk(p.due) && p.due>=date,'Encomenda ou vencimento indisponível para lançamento.');
      assert(!s.obligations.some((o) => o.order_id===order.id),'A encomenda já tem conta a receber.');
      return { id:addAccount(s,{ order_id:order.id,direction:'receivable',category_id:s.categories.find((c) => c.system_key==='orders').id,
        description:'Encomenda anterior '+order.public_code,amount_cents:order.quoted_total_cents,booked_date:date,due_date:p.due }) };
    }
    if (command==='recurring') {
      const id = p.id || key(), old = s.recurring.find((r) => r.id===id);
      const row = { id, description:text(p.description,180,2),category_id:category(s,p.categoryId,'payable'),
        amount_cents:cents(p.amountCents),start_month:p.month,due_day:cents(p.dueDay,31),supplier_id:p.supplierId,active:p.active };
      assert(row.amount_cents>0 && row.due_day>0 && dateOk(p.month) && month(p.month)===p.month && typeof p.active==='boolean','Recorrência inválida.');
      if (old) Object.assign(old,row); else s.recurring.push(row);
      return { id };
    }
    if (command==='generate') {
      const r = s.recurring.find((entry) => entry.id===p.id && entry.active);
      const today = open(s,day());
      assert(r && dateOk(p.month) && p.month===month(p.month) && p.month>=r.start_month && p.month<=shift(today,12),'Competência inválida.');
      category(s,r.category_id,'payable');
      const existing = s.obligations.find((o) => o.recurring_id===r.id && o.recurring_month===p.month);
      if (existing) return { id:existing.id };
      const due = [offset(p.month,r.due_day-1),offset(shift(p.month,1),-1)].sort()[0];
      return { id:addAccount(s,{ ...r,id:key(),direction:'payable',booked_date:today,due_date:[due,today].sort().at(-1),
        recurring_id:r.id,recurring_month:p.month }) };
    }
    if (command==='close'||command==='reopen') {
      const date = p.month, note = text(p.note,1000), last = closed(s);
      assert(dateOk(date)&&month(date)===date&&date<month(day()),'Informe um mês encerrado.');
      let snapshot = null;
      if (command==='reopen') assert(date===last,'Só o último período fechado pode ser reaberto.');
      else {
        assert(!last||date>last,'Feche períodos em ordem cronológica.');
        const r = report(s,date,offset(shift(date,1),-1));
        assert(r.cash.has_opening,'Registre o saldo inicial antes de fechar.');
        const counted = signed(p.direction)*cents(p.reconciledCents);
        assert(counted===r.cash.ending_balance,'O saldo conciliado difere do saldo registrado.');
        snapshot = { cash:r.cash,balances:r.totals,reconciledCents:counted,
          unpaid:r.obligations.filter((o) => !o.cancelled&&o.outstanding_cents>0).map(({ id,direction,outstanding_cents,due_date }) => ({ id,direction,outstanding_cents,due_date })) };
      }
      s.periods.push({ id:s.periods.length+1,month:date,kind:command,note,snapshot,actor:'demo' });
      return { month:date };
    }
    throw new Error('Operação financeira desconhecida.');
  }

  function snapshot(s,o) {
    const defaults = db.settings, approved = approvals(o.items.map((i) => i.id)), rows = [], missing = [];
    for (const item of o.items) {
      const approval = approved.find((a) => a.order_item_id===item.id);
      const recipe = approval ? db.recipes.find((r) => r.id===approval.recipe_id)
        : !item.customization && !item.option_ids?.length ? db.recipes.filter((r) => r.product_id===item.product_id).sort((a,b) => b.version-a.version)[0] : null;
      if (!recipe) { missing.push(item.product_name); continue; }
      const units = item.qty*(approval?.units_per_item || 1);
      const lines = db.items.filter((i) => i.recipe_id===recipe.id);
      const inputCosts = lines.map((line) => {
        const input = db.ingredients.find((i) => i.id===line.ingredient_id);
        const source = UNITS[input?.purchase_unit], used = UNITS[line.unit];
        if (!input?.purchase_cost_cents || !source || used.dim!==source.dim) return null;
        return line.qty*used.toBase*input.purchase_cost_cents/(input.purchase_qty*source.toBase);
      });
      const ingredient = !lines.length || inputCosts.includes(null) ? null : inputCosts.reduce((a,b) => a+b,0)*units/(recipe.yield_units*(1-recipe.loss_pct));
      if (ingredient==null) missing.push(item.product_name);
      rows.push({ orderItemId:item.id,productId:item.product_id,name:item.product_name,recipeId:recipe.id,version:recipe.version,units,
        ingredient,packaging:recipe.packaging_cents*units,labor:recipe.labor_minutes*defaults.labor_hour_cents*units/60,
        overhead:defaults.overhead_monthly_cents*units/defaults.units_monthly });
    }
    const complete = rows.length===o.items.length && rows.length>0;
    s.costs.push({ order_id:o.id,public_code:o.public_code,report_date:day(),quote_cents:o.quoted_total_cents,
      recipe_snapshots:rows.map((r) => ({ ...r,ingredientCents:r.ingredient==null ? null : Math.round(r.ingredient),
        packagingCents:Math.round(r.packaging),laborCents:Math.round(r.labor),overheadCents:Math.round(r.overhead) })),
      ingredients_cents:complete&&!missing.length ? Math.round(sum(rows,'ingredient')) : null,
      packaging_cents:complete ? Math.round(sum(rows,'packaging')) : null,labor_cents:complete ? Math.round(sum(rows,'labor')) : null,
      overhead_cents:complete ? Math.round(sum(rows,'overhead')) : null,
      fees_cents:complete||!defaults.fixed_fee_cents ? Math.round(o.quoted_total_cents*defaults.pct_fees+defaults.fixed_fee_cents*sum(rows,'units')) : null,
      missing_items:missing.length || complete ? missing : ['Sem itens com ficha técnica'] });
  }
  function integration(s,type,row,status) {
    const isOrder = type==='orders', date = day(), link = isOrder ? 'order_id' : 'purchase_id';
    if ((isOrder && status==='confirmado') || (!isOrder && status==='ordered')) {
      if (s.obligations.some((o) => o[link]===row.id) || s.costs.some((p) => p.order_id===row.id)) return;
      const amount = isOrder ? row.quoted_total_cents : row.total_cents;
      if (amount>0) addAccount(s,{ [link]:row.id,direction:isOrder?'receivable':'payable',category_id:s.categories.find((c) => c.system_key===type).id,
        amount_cents:amount, description:isOrder ? 'Encomenda '+row.public_code : 'Compra '+row.id.slice(0,8).toUpperCase(),
        booked_date:open(s,date),due_date:[date,isOrder?row.event_date:row.expected_date || date].sort().at(-1),supplier_id:row.supplier_id });
      if (isOrder) snapshot(s,row);
    }
    if (status==='cancelado'||status==='cancelled') {
      const o = balances(s,date).find((due) => due[link]===row.id && !due.cancelled);
      if (!o) return;
      const target = isOrder ? 0 : Math.min(o.net_cents,sum(row.items,'received_cents'));
      if (isOrder || target!==o.net_cents) s.adjustments.push({ obligation_id:o.id,book_date:open(s,date),delta_cents:target-o.net_cents,
        kind:target===0?'cancel':'purchase_balance',reason:'Cancelamento' });
    }
  }
  return {
    overview(from,to) {
      if (from == null && to == null) { from = month(day()); to = offset(shift(from,1),-1); }
      assert(dateOk(from)&&dateOk(to)&&from<=to&&to<=offset(from,366)&&to<=offset(day(),366),'Escolha um intervalo válido de até 367 dias.');
      return structuredClone(report(state,from,to));
    },
    history(id) {
      return structuredClone({
        transactions:state.transactions.filter((t) => t.obligation_id===id).reverse(),
        adjustments:state.adjustments.filter((a) => a.obligation_id===id).reverse(),
      });
    },
    mutate(command,payload,id) {
      assert(typeof id==='string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id),'Chave de operação inválida.');
      const signature = JSON.stringify({ command,payload }, (_,x) => x&&typeof x==='object'&&!Array.isArray(x)
        ? Object.fromEntries(Object.keys(x).sort().map((k) => [k,x[k]])) : x);
      if (state.requests[id]) {
        assert(state.requests[id].signature===signature,'Chave de operação já usada com outros dados.');
        return structuredClone(state.requests[id].result);
      }
      const next = structuredClone(state), result = apply(next,command,payload);
      next.requests[id] = { signature,result };
      state = next;
      return structuredClone(result);
    },
    transition(type, row, status) {
      const next = structuredClone(state);
      integration(next,type,row,status);
      state = next;
    },
  };
}
