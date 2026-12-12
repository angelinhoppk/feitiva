/* Feitiva — motor de cardápio e pedido das demos (sem dependências).
   Cada página define window.LOJA = { nome, whatsapp, entrega:{taxa, minimo}, itens:[{id, cat, nome, desc, preco, tag, variantes:[{nome, preco}]}] }.
   O pedido vira uma mensagem pronta no WhatsApp. É uma demonstração: o número é o da Feitiva, nenhuma loja real recebe. */
(function () {
  'use strict';
  var L = window.LOJA; if (!L) return;
  var d = document, $ = function (s, r) { return (r || d).querySelector(s); };
  var brl = function (v) { return 'R$ ' + (v % 1 ? v.toFixed(2).replace('.', ',') : v); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var key = 'pedido-' + L.nome;
  var cart = []; try { cart = JSON.parse(sessionStorage.getItem(key)) || []; } catch (e) {}
  var save = function () { try { sessionStorage.setItem(key, JSON.stringify(cart)); } catch (e) {} };

  /* Cardápio por categoria, com navegação por âncoras */
  var menu = $('[data-menu]'), cats = [];
  L.itens.forEach(function (it) { if (cats.indexOf(it.cat) < 0) cats.push(it.cat); });
  var nav = $('[data-cats]');
  if (nav) nav.innerHTML = cats.map(function (c, i) { return '<a href="#cat-' + i + '">' + esc(c) + '</a>'; }).join('');
  menu.innerHTML = cats.map(function (c, i) {
    return '<section class="cat" id="cat-' + i + '" aria-labelledby="cat-t-' + i + '"><h3 class="cat-t" id="cat-t-' + i + '">' + esc(c) + '</h3><ul class="items">' +
      L.itens.filter(function (it) { return it.cat === c; }).map(function (it) {
        var v = it.variantes;
        return '<li class="item"><div class="item-txt"><h4>' + esc(it.nome) + (it.tag ? ' <span class="tag">' + esc(it.tag) + '</span>' : '') + '</h4><p>' + esc(it.desc) + '</p>' +
          (v ? '<div class="vars" role="radiogroup" aria-label="Tamanho de ' + esc(it.nome) + '">' + v.map(function (x, j) {
            return '<label><input type="radio" name="v-' + it.id + '" value="' + j + '"' + (j === 0 ? ' checked' : '') + '><span>' + esc(x.nome) + ' · ' + brl(x.preco) + '</span></label>'; }).join('') + '</div>' : '') +
          '</div><div class="item-buy"><span class="item-p">' + (v ? '<small>a partir de</small>' + brl(v[0].preco) : brl(it.preco)) + '</span>' +
          '<button type="button" class="add" data-add="' + it.id + '" aria-label="Adicionar ' + esc(it.nome) + '">Adicionar</button></div></li>';
      }).join('') + '</ul></section>';
  }).join('');

  var byId = {}; L.itens.forEach(function (it) { byId[it.id] = it; });
  var live = $('[data-cart-live]');
  menu.addEventListener('click', function (e) {
    var b = e.target.closest('[data-add]'); if (!b) return;
    var it = byId[b.dataset.add], vi = 0;
    if (it.variantes) { var r = d.querySelector('input[name="v-' + it.id + '"]:checked'); vi = r ? +r.value : 0; }
    var k = it.id + ':' + vi, line = cart.filter(function (x) { return x.k === k; })[0];
    if (line) line.q++; else cart.push({ k: k, id: it.id, v: vi, q: 1 });
    save(); render(); b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
    if (live) live.textContent = it.nome + ' adicionado ao pedido.';
  });

  /* Sacola */
  var bag = $('[data-bag]'), list = $('[data-bag-list]'), tot = $('[data-bag-total]'), fab = $('[data-bag-open]'), count = $('[data-bag-count]');
  var lineInfo = function (x) { var it = byId[x.id], v = it.variantes ? it.variantes[x.v] : null; return { nome: it.nome + (v ? ' (' + v.nome + ')' : ''), preco: v ? v.preco : it.preco }; };
  var mode = function () { var m = d.querySelector('input[name="modo"]:checked'); return m ? m.value : 'retirada'; };
  var totals = function () {
    var sub = cart.reduce(function (s, x) { return s + lineInfo(x).preco * x.q; }, 0);
    var taxa = mode() === 'entrega' && L.entrega ? L.entrega.taxa : 0;
    return { sub: sub, taxa: taxa, total: sub + taxa, n: cart.reduce(function (s, x) { return s + x.q; }, 0) };
  };
  var render = function () {
    var t = totals();
    count.textContent = t.n; fab.hidden = !t.n;
    list.innerHTML = cart.length ? cart.map(function (x, i) {
      var li = lineInfo(x);
      return '<li><span class="b-n">' + esc(li.nome) + '</span><span class="b-q"><button type="button" data-q="' + i + '" data-d="-1" aria-label="Tirar um">−</button><b>' + x.q + '</b><button type="button" data-q="' + i + '" data-d="1" aria-label="Pôr mais um">+</button></span><span class="b-p">' + brl(li.preco * x.q) + '</span></li>';
    }).join('') : '<li class="b-empty">Sua sacola está vazia.</li>';
    tot.innerHTML = (t.taxa ? '<span>Entrega</span><span>' + brl(t.taxa) + '</span>' : '') + '<strong>Total</strong><strong>' + brl(t.total) + '</strong>';
    var minOk = !L.entrega || !L.entrega.minimo || mode() !== 'entrega' || t.sub >= L.entrega.minimo;
    var warn = $('[data-bag-min]'); if (warn) warn.hidden = minOk;
  };
  list.addEventListener('click', function (e) {
    var b = e.target.closest('[data-q]'); if (!b) return;
    var x = cart[+b.dataset.q]; x.q += +b.dataset.d; if (x.q <= 0) cart.splice(+b.dataset.q, 1);
    save(); render();
  });
  d.querySelectorAll('input[name="modo"]').forEach(function (r) { r.addEventListener('change', function () { $('[data-addr]').hidden = mode() !== 'entrega'; render(); }); });

  var opener;
  var open = function () { opener = d.activeElement; bag.hidden = false; d.body.classList.add('bag-on'); $('[data-bag-close]').focus(); };
  var close = function () { bag.hidden = true; d.body.classList.remove('bag-on'); if (opener) opener.focus(); };
  fab.addEventListener('click', open);
  $('[data-bag-close]').addEventListener('click', close);
  bag.addEventListener('click', function (e) { if (e.target === bag) close(); });
  d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !bag.hidden) close(); });

  /* Envio pelo WhatsApp */
  $('[data-bag-form]').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, err = $('[data-bag-err]'), t = totals(), msg = '';
    var nome = f.elements.nome.value.trim(), end = f.elements.endereco ? f.elements.endereco.value.trim() : '';
    if (!cart.length) msg = 'Adicione pelo menos um item.';
    else if (nome.length < 2) msg = 'Escreva seu nome.';
    else if (mode() === 'entrega' && end.length < 6) msg = 'Informe o endereço de entrega.';
    else if (L.entrega && L.entrega.minimo && mode() === 'entrega' && t.sub < L.entrega.minimo) msg = 'O pedido mínimo para entrega é ' + brl(L.entrega.minimo) + '.';
    err.textContent = msg; if (msg) return;
    var data = f.elements.data ? f.elements.data.value : '';
    var lines = ['Olá, ' + L.nome + '! Quero fazer um pedido (demonstração Feitiva):', ''];
    cart.forEach(function (x) { var li = lineInfo(x); lines.push(x.q + 'x ' + li.nome + ' · ' + brl(li.preco * x.q)); });
    lines.push('', (t.taxa ? 'Entrega: ' + brl(t.taxa) + '\n' : '') + 'Total: ' + brl(t.total), '', 'Nome: ' + nome, (mode() === 'entrega' ? 'Entrega em: ' + end : 'Vou retirar'));
    if (data) lines.push('Para: ' + data.split('-').reverse().join('/'));
    if (f.elements.obs && f.elements.obs.value.trim()) lines.push('Obs.: ' + f.elements.obs.value.trim());
    window.open('https://wa.me/' + L.whatsapp + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
    $('[data-bag-ok]').hidden = false;
  });

  var dt = d.querySelector('[data-bag-form] input[name=data]');
  if (dt && L.antecedencia) { var m = new Date(); m.setDate(m.getDate() + L.antecedencia); dt.min = m.toISOString().slice(0, 10); if (!dt.value) dt.value = dt.min; }
  render();
})();
