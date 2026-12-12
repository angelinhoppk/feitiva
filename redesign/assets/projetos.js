/* Feitiva — página de projetos (fase 09): filtros gerados a partir dos dados, URL compartilhável e visualização em grade ou lista. */
(function () {
  'use strict';
  var d = document, list = d.querySelector('.pc-list'); if (!list) return;
  var items = [].slice.call(list.querySelectorAll('.pc'));
  var TIPO = { site: 'Websites', sistema: 'Sistemas', integrada: 'Soluções integradas' };
  var state = { tipo: '', seg: '' };

  var has = function (it, k, v) { return !v || it.dataset[k].split(' ').indexOf(v) >= 0; };
  var match = function (it, s) { return has(it, 'tipo', s.tipo) && has(it, 'seg', s.seg); };

  // Opções saem dos próprios projetos: um projeto novo cria o filtro sozinho
  var opts = { tipo: [], seg: [] }, segLabel = {};
  items.forEach(function (it) {
    it.dataset.tipo.split(' ').forEach(function (t) { if (opts.tipo.indexOf(t) < 0) opts.tipo.push(t); });
    if (opts.seg.indexOf(it.dataset.seg) < 0) { opts.seg.push(it.dataset.seg); segLabel[it.dataset.seg] = it.dataset.segLabel; }
  });
  opts.tipo.sort(function (a, b) { return Object.keys(TIPO).indexOf(a) - Object.keys(TIPO).indexOf(b); });

  var groups = {};
  ['tipo', 'seg'].forEach(function (k) {
    var g = d.querySelector('[data-fgroup="' + k + '"]'); groups[k] = g;
    [''].concat(opts[k]).forEach(function (v) {
      var b = d.createElement('button'); b.type = 'button'; b.dataset.k = k; b.dataset.v = v;
      b.innerHTML = (v ? (k === 'tipo' ? TIPO[v] : segLabel[v]) : (k === 'tipo' ? 'Todos os tipos' : 'Todos os segmentos')) + ' <span class="cnt"></span>';
      b.addEventListener('click', function () { state[k] = v; apply(true); });
      g.appendChild(b);
    });
  });

  var status = d.querySelector('[data-fstatus]'), empty = d.querySelector('[data-empty]');
  var apply = function (push) {
    var n = 0;
    items.forEach(function (it) { var ok = match(it, state); it.hidden = !ok; if (ok) n++; });
    // contagem de cada opção considera o outro filtro já escolhido
    d.querySelectorAll('.fgroup button').forEach(function (b) {
      var s = { tipo: state.tipo, seg: state.seg }; s[b.dataset.k] = b.dataset.v;
      var c = items.filter(function (it) { return match(it, s); }).length;
      b.querySelector('.cnt').textContent = c;
      b.setAttribute('aria-pressed', state[b.dataset.k] === b.dataset.v);
      b.disabled = c === 0 && state[b.dataset.k] !== b.dataset.v;
    });
    empty.hidden = n > 0;
    status.textContent = n + (n === 1 ? ' projeto' : ' projetos');
    if (push) {
      var p = new URLSearchParams();
      if (state.tipo) p.set('tipo', state.tipo);
      if (state.seg) p.set('segmento', state.seg);
      var q = p.toString(); history.replaceState(null, '', location.pathname + (q ? '?' + q : ''));
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) { list.classList.remove('swap'); void list.offsetWidth; list.classList.add('swap'); }
    }
  };
  d.querySelector('[data-clear]').addEventListener('click', function () { state.tipo = state.seg = ''; apply(true); });

  // Estado inicial vem da URL (link compartilhável; voltar preserva o filtro)
  var p = new URLSearchParams(location.search);
  if (opts.tipo.indexOf(p.get('tipo')) >= 0) state.tipo = p.get('tipo');
  if (opts.seg.indexOf(p.get('segmento')) >= 0) state.seg = p.get('segmento');

  // Grade ou lista, lembrada no navegador
  var vb = d.querySelectorAll('[data-view]');
  var setView = function (v) { list.dataset.viewMode = v; vb.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.view === v); }); try { localStorage.setItem('fv-view', v); } catch (e) {} };
  vb.forEach(function (b) { b.addEventListener('click', function () { setView(b.dataset.view); }); });
  try { if (localStorage.getItem('fv-view') === 'list') setView('list'); } catch (e) {}

  apply(false);
})();
