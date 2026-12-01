// FEI-002-R3: clientes (unificação, anonimização, retenção), fatores de produção das opções e prontidão do estoque.
export function addR3Views({ views, api, main, head, dialog, toast, empty, esc, route, demo }) {
  const $ = (s) => main.querySelector(s);
  const fmt = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
  const phone = (p) => (p && p.length >= 10 && p !== '0000000000' ? `(${p.slice(0, 2)}) ${p.slice(2, -4)}-${p.slice(-4)}` : '—');
  const run = async (fn, msg) => { try { await fn(); toast(msg); route(); } catch (e) { toast(e.message, true); } };
  const reasonField = (label = 'Motivo') => `<label>${label}<input name="why" maxlength="300" required></label>`;
  const needReason = (d) => (String(d.why || '').trim().length >= 3 ? null : 'Informe o motivo (mínimo 3 caracteres).');

  views.clientes = async (params) => {
    const q = params.get('q') || '';
    const list = await api.searchCustomers(q);
    main.innerHTML = head('Clientes', 'Busque por telefone ou nome. Unifique cadastros duplicados e atenda pedidos de anonimização sem perder o histórico financeiro.') + `
      <form class="card" id="cli-search" role="search"><div class="form-grid"><label>Telefone ou nome<input name="q" value="${esc(q)}" maxlength="60" autocomplete="off"></label></div>
      <div class="actions"><button class="btn primary">Buscar</button><a class="btn" href="#/retencao">Candidatos à retenção</a></div></form>
      <section class="card" style="margin-top:16px">${list.length ? `<div class="table-wrap"><table><thead><tr>
        <th scope="col">Unificar</th><th scope="col">Cliente</th><th scope="col">Telefone</th><th scope="col" class="num">Encomendas</th><th scope="col">Última</th><th scope="col">Situação</th><th scope="col"></th></tr></thead><tbody>
        ${list.map((c) => `<tr><td><input type="checkbox" data-pick="${esc(c.id)}" aria-label="Selecionar ${esc(c.name)}" ${c.merged_into || c.anonymized_at ? 'disabled' : ''}></td>
          <td>${esc(c.name)}${c.email ? `<br><span class="hint">${esc(c.email)}</span>` : ''}</td><td>${esc(phone(c.phone))}</td><td class="num">${c.orders}</td><td>${fmt(c.lastOrder)}</td>
          <td>${c.anonymized_at ? '<span class="badge off">anonimizado</span>' : c.merged_into ? '<span class="badge off">unificado</span>' : c.open ? '<span class="badge confirmado">em andamento</span>' : '<span class="badge on">ativo</span>'}</td>
          <td class="num">${c.anonymized_at || c.merged_into ? '' : `<button class="btn small danger" data-anon="${esc(c.id)}">Anonimizar</button>`}</td></tr>`).join('')}
        </tbody></table></div><div class="actions" style="margin-top:12px"><button class="btn" id="cli-merge" disabled>Unificar 2 selecionados</button>
        <span class="hint">O primeiro marcado vira o cadastro principal.</span></div>` : empty(q ? 'Nenhum cliente encontrado.' : 'Digite um telefone ou nome para buscar.')}</section>`;
    $('#cli-search').onsubmit = (e) => { e.preventDefault(); location.hash = `#/clientes?q=${encodeURIComponent(e.target.q.value.trim())}`; };
    const picked = [];
    main.querySelectorAll('[data-pick]').forEach((box) => (box.onchange = () => {
      const i = picked.indexOf(box.dataset.pick);
      if (box.checked && i < 0) picked.push(box.dataset.pick); else if (!box.checked && i >= 0) picked.splice(i, 1);
      $('#cli-merge').disabled = picked.length !== 2;
    }));
    if ($('#cli-merge')) $('#cli-merge').onclick = async () => {
      const [keep, merge] = picked.map((id) => list.find((c) => c.id === id));
      const r = await dialog({ title: 'Unificar cadastros?', confirm: 'Unificar', danger: true,
        body: `<p><b>${esc(keep.name)}</b> (${esc(phone(keep.phone))}) fica como principal.<br><b>${esc(merge.name)}</b> (${esc(phone(merge.phone))}) passa a apontar para ele.</p>
          <p class="muted">Encomendas e contas não são reescritas; relatórios passam a contar como a mesma pessoa. A operação fica registrada.</p>${reasonField()}`,
        validate: needReason });
      if (r) run(() => api.mergeCustomers(keep.id, merge.id, r.why.trim()), 'Cadastros unificados.');
    };
    main.querySelectorAll('[data-anon]').forEach((b) => (b.onclick = () => anonymize(list.find((c) => c.id === b.dataset.anon))));
  };

  async function anonymize(c) {
    const r = await dialog({ title: `Anonimizar ${c.name}?`, confirm: 'Anonimizar definitivamente', danger: true,
      body: `<p>Nome, telefone, e-mail, endereço, observações e personalizações deste cliente (e de cadastros unificados a ele) serão substituídos. Valores, contas e pagamentos continuam no histórico.</p>
        <p class="muted">Não é possível desfazer. Bloqueado se houver encomenda em andamento, saldo ou reembolso pendente.</p>${reasonField('Motivo (ex.: pedido do titular, prazo de retenção)')}`,
      validate: needReason });
    if (r) run(() => api.anonymizeCustomer(c.id || c.customerId, r.why.trim()), 'Cliente anonimizado.');
  }

  views.retencao = async (params) => {
    const months = Math.min(120, Math.max(6, Number(params.get('meses')) || 24));
    const list = await api.privacyCandidates(months);
    main.innerHTML = head('Retenção de dados', 'Clientes sem encomenda há mais tempo que o prazo escolhido, sem pendências. O prazo oficial depende da política aprovada pelo jurídico.') + `
      <form class="card" id="ret-form"><div class="form-grid"><label>Última encomenda há mais de (meses)<input name="m" type="number" min="6" max="120" value="${months}"></label></div>
      <div class="actions"><button class="btn primary">Atualizar</button><a class="btn" href="#/clientes">Voltar a clientes</a></div></form>
      <section class="card" style="margin-top:16px">${list.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Cliente</th><th scope="col">Última encomenda</th><th scope="col" class="num">Encomendas</th><th scope="col"></th></tr></thead><tbody>
        ${list.map((c) => `<tr><td><code>${esc(String(c.customerId).slice(0, 8))}</code></td><td>${fmt(c.lastOrder)}</td><td class="num">${c.orders}</td>
          <td class="num"><button class="btn small danger" data-anon="${esc(c.customerId)}">Anonimizar</button></td></tr>`).join('')}</tbody></table></div>` : empty('Nenhum cliente elegível neste prazo.')}</section>`;
    $('#ret-form').onsubmit = (e) => { e.preventDefault(); location.hash = `#/retencao?meses=${encodeURIComponent(e.target.m.value)}`; };
    main.querySelectorAll('[data-anon]').forEach((b) => (b.onclick = () => anonymize({ customerId: b.dataset.anon, name: 'cliente ' + b.dataset.anon.slice(0, 8) })));
  };

  views.opcoes = async () => {
    const [products, options] = await Promise.all([api.listProducts(), api.listAllOptions()]);
    const byProduct = (pid) => options.filter((o) => o.product_id === pid);
    main.innerHTML = head('Fatores de produção', 'Quanto da ficha técnica cada opção consome (1 = ficha normal, 1,5 = 50% a mais). Opções marcadas para revisão exigem aprovação manual da ficha antes de confirmar a encomenda.') +
      products.filter((p) => byProduct(p.id).length).map((p) => `<section class="card"><h2>${esc(p.name)}</h2><div class="table-wrap"><table><thead><tr>
        <th scope="col">Opção</th><th scope="col">Tipo</th><th scope="col">Fator</th><th scope="col">Revisão manual</th><th scope="col"></th></tr></thead><tbody>
        ${byProduct(p.id).map((o) => `<tr data-opt="${esc(o.id)}"><td>${esc(o.label)}${o.active ? '' : ' <span class="badge off">inativa</span>'}</td><td>${esc(o.kind)}</td>
          <td><input name="factor" inputmode="decimal" value="${esc(String(o.production_factor ?? 1).replace('.', ','))}" aria-label="Fator de ${esc(o.label)}" style="max-width:110px"></td>
          <td><input type="checkbox" name="review" ${o.needs_review ? 'checked' : ''} aria-label="Revisão manual para ${esc(o.label)}"></td>
          <td class="num"><button class="btn small" data-save="${esc(o.id)}">Salvar</button></td></tr>`).join('')}</tbody></table></div></section>`).join('') || empty('Nenhuma opção cadastrada.');
    main.querySelectorAll('[data-save]').forEach((b) => (b.onclick = () => {
      const row = b.closest('tr');
      const factor = Number(String(row.querySelector('[name=factor]').value).trim().replace(',', '.'));
      if (!(factor > 0 && factor <= 10) || Math.round(factor * 10000) !== factor * 10000) return toast('Fator entre 0,0001 e 10, com até 4 casas.', true);
      run(() => api.saveOptionFactor(b.dataset.save, factor, row.querySelector('[name=review]').checked), 'Fator de produção salvo.');
    }));
  };

  views.prontidao = async () => {
    const list = await api.inventoryReadiness();
    main.innerHTML = head('Prontidão do estoque', 'Simulação das encomendas em aberto (solicitadas e orçadas): o que vai exigir revisão da ficha ou faltar no estoque ao confirmar. Nada é reservado.') +
      (demo ? '<p class="hint">Na demonstração a simulação não é calculada.</p>' : '') +
      (list.length ? `<section class="card"><div class="table-wrap"><table><thead><tr><th scope="col">Encomenda</th><th scope="col">Data</th><th scope="col">Revisar ficha</th><th scope="col">Faltas previstas</th><th scope="col"></th></tr></thead><tbody>
        ${list.map((r) => `<tr><td>${esc(r.code)}</td><td>${fmt(r.date)}</td><td>${r.review.length ? esc(r.review.join(', ')) : '—'}</td>
          <td>${r.shortages.length ? r.shortages.map((s) => `${esc(s.ingredient)}: ${esc(String(s.missing).replace('.', ','))}`).join('<br>') : '—'}</td>
          <td class="num"><a class="btn small" href="#/revisar-estoque?pedido=${esc(r.orderId)}">Revisar</a></td></tr>`).join('')}</tbody></table></div></section>`
        : empty('Nenhuma encomenda em aberto com revisão pendente ou falta prevista.'));
  };

  views.seguranca = async () => {
    if (demo || !api.mfaFactors) {
      main.innerHTML = head('Segurança da conta', 'Autenticação em dois fatores (TOTP) disponível quando o painel estiver ligado ao Supabase.') + empty('Na demonstração não há contas reais.');
      return;
    }
    const factors = await api.mfaFactors();
    const verified = factors.filter((f) => f.status === 'verified');
    main.innerHTML = head('Segurança da conta', 'Ative a verificação em dois fatores com um aplicativo autenticador (Google Authenticator, Authy, 1Password…). Depois que todos os administradores ativarem, a MFA pode ser exigida pelo banco.') + `
      <section class="card"><p>${verified.length ? `<span class="badge on">MFA ativa</span> ${verified.length} fator(es) verificado(s).` : '<span class="badge solicitado">MFA não ativada</span>'}</p>
      ${verified.length ? '' : '<button class="btn primary" id="mfa-enroll">Ativar verificação em dois fatores</button>'}</section>`;
    if ($('#mfa-enroll')) $('#mfa-enroll').onclick = async () => {
      let f; try { f = await api.enrollMfa(); } catch (e) { return toast(e.message, true); }
      const qr = typeof f.qr === 'string' && f.qr.startsWith('data:image/svg+xml') ? `<img src="${esc(f.qr)}" alt="QR code para o aplicativo autenticador" width="200" height="200">` : '';
      const r = await dialog({ title: 'Ativar MFA', confirm: 'Confirmar código',
        body: `${qr}<p>Ou digite a chave no aplicativo: <code>${esc(f.secret || '')}</code></p><label>Código de 6 dígitos<input name="code" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" required autocomplete="one-time-code"></label>`,
        validate: (d) => (/^\d{6}$/.test(d.code || '') ? null : 'Digite os 6 dígitos.') });
      if (r) run(() => api.confirmMfa(f.id, r.code), 'MFA ativada. Use o código a cada entrada.');
    };
  };
}
