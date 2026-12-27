/* Feitiva: menu do celular e formulário de contato. Sem dependências. */
(function () {
  'use strict';
  var d = document;

  var menu = d.querySelector('.menu');
  if (menu) {
    menu.addEventListener('click', function (e) { if (e.target.closest('nav a')) menu.open = false; });
    d.addEventListener('click', function (e) { if (!menu.contains(e.target)) menu.open = false; });
    d.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); }
    });
  }

  var f = d.querySelector('[data-form]');
  if (!f) return;
  f.hidden = false;
  var el = function (n) { return f.elements[n]; };
  var st = f.querySelector('.status'), btn = f.querySelector('[type=submit]'), done = d.querySelector('.done');

  var digits = function () {
    var v = el('phone').value.replace(/\D/g, '');
    return v.length > 11 && v.slice(0, 2) === '55' ? v.slice(2) : v;
  };
  // (11) 91234-5678, formatado ao sair do campo para não atrapalhar a digitação
  var mask = function () {
    var v = digits();
    if (v.length === 10 || v.length === 11) el('phone').value = '(' + v.slice(0, 2) + ') ' + v.slice(2, -4) + '-' + v.slice(-4);
  };
  var setErr = function (n, msg) {
    d.getElementById('e-' + n).textContent = msg;
    if (msg) el(n).setAttribute('aria-invalid', 'true'); else el(n).removeAttribute('aria-invalid');
    return !msg;
  };
  var check = {
    name: function () { return setErr('name', el('name').value.trim().length >= 2 ? '' : 'Escreva o seu nome.'); },
    phone: function () {
      var n = digits().length;
      if (!n) return setErr('phone', el('email').value.trim() ? '' : 'Informe um WhatsApp ou um e-mail para a resposta.');
      return setErr('phone', n === 10 || n === 11 ? '' : 'Confira o número com DDD, como (11) 91234-5678.');
    },
    email: function () {
      var v = el('email').value.trim();
      return setErr('email', !v || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Confira o e-mail, como nome@exemplo.com.br.');
    }
  };
  ['name', 'phone', 'email'].forEach(function (n) {
    el(n).addEventListener('blur', function () { if (n === 'phone') mask(); if (this.value) check[n](); });
    el(n).addEventListener('input', function () { if (this.hasAttribute('aria-invalid')) check[n](); if (n === 'email') setErr('phone', ''); });
  });

  var say = function (m, bad) { st.textContent = m; st.classList.toggle('bad', !!bad); };
  var finish = function (data) {
    var t = 'Olá! Sou ' + data.name + ' e acabei de enviar um pedido pelo site da Feitiva.' + (data.message ? '\n\n' + data.message : '');
    done.querySelector('[data-wa]').href = 'https://wa.me/' + f.dataset.wa + '?text=' + encodeURIComponent(t);
    f.hidden = true; done.hidden = false; done.focus();
  };

  f.addEventListener('submit', function (e) {
    e.preventDefault();
    mask();
    var bad = ['name', 'phone', 'email'].filter(function (n) { return !check[n](); });
    if (bad.length) { el(bad[0]).focus(); return; }
    var p = new URLSearchParams(location.search);
    var data = {};
    ['name', 'phone', 'email', 'message'].forEach(function (n) { data[n] = el(n).value.trim(); });
    if (el('website').value) { finish(data); return; } // campo invisível: só robô preenche
    data.origin = { page: location.pathname, referrer: d.referrer || '', utm_source: p.get('utm_source') || '', utm_medium: p.get('utm_medium') || '', utm_campaign: p.get('utm_campaign') || '' };
    btn.disabled = true; say('Enviando…');
    fetch(f.dataset.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: f.dataset.key, Prefer: 'return=minimal' },
      body: JSON.stringify(data)
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      say(''); finish(data);
    }).catch(function () {
      say('O pedido não foi enviado. Tente de novo ou chame no WhatsApp.', true);
    }).then(function () { btn.disabled = false; });
  });
})();
