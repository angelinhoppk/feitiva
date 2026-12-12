/* Feitiva — protótipo: header e hero "Everything Connected" (fase 06). Sem dependências. */
(function () {
  'use strict';
  var d = document, reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Header: translúcido e mais baixo depois do topo */
  var hdr = d.querySelector('[data-hdr]');
  var mcta = d.querySelector('[data-mcta]'), acts = d.querySelector('.hero .acts');
  var onScroll = function () {
    hdr.classList.toggle('is-scrolled', window.scrollY > 8);
    if (mcta) mcta.classList.toggle('is-on', acts ? acts.getBoundingClientRect().bottom < 0 : window.scrollY > 400);
  };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* Menu mobile: tela cheia, ESC fecha, foco preso dentro */
  var mb = d.querySelector('[data-menu-btn]'), mm = d.querySelector('[data-menu]');
  var setMenu = function (open) {
    mb.setAttribute('aria-expanded', open); mm.hidden = !open;
    mb.querySelector('.sr').textContent = open ? 'Fechar menu' : 'Abrir menu';
    d.body.style.overflow = open ? 'hidden' : '';
    if (open) mm.querySelector('a').focus(); else mb.focus();
  };
  mb.addEventListener('click', function () { setMenu(mm.hidden); });
  mm.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  d.addEventListener('keydown', function (e) {
    if (mm.hidden) return;
    if (e.key === 'Escape') setMenu(false);
    if (e.key === 'Tab') {
      var f = [mb].concat([].slice.call(mm.querySelectorAll('a'))), i = f.indexOf(d.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });

  /* Hero */
  var st = d.querySelector('[data-stage]'); if (!st) return;
  var SEG = {
    barbearia: { biz: 'Barbearia Navalha', q1: 'Qual serviço?', s0: 'Corte', p0: 'R$ 45', s1: 'Corte + barba', p1: 'R$ 70', s2: 'Barba', p2: 'R$ 35',
      q2: 'Escolha o horário', day: 'SEX · 14 DEZ', h: ['10:00', '11:30', '14:30', '16:00', '17:30', '19:00'], when: 'Sex, 14:30', who: 'com Rafael',
      okh: 'Confirmado', list: 'AGENDA · SEX 14 DEZ', r0: 'Corte · Lucas', r2: 'Barba · André', cli: 'Pedro', ok: 'CONFIRMADO', who2: 'RAFAEL', r0h: '10:00', r2h: '16:00' },
    restaurante: { biz: 'Na Chapa Burger', q1: 'O que vai pedir?', s0: 'Clássico', p0: 'R$ 32', s1: 'Combo duplo', p1: 'R$ 49', s2: 'Batata rústica', p2: 'R$ 18',
      q2: 'Quando retirar?', day: 'HOJE · 14 DEZ', h: ['18:30', '18:45', '19:00', '19:15', '19:30', '19:45'], when: 'Retirada 19:00', who: 'pedido #128',
      okh: 'Pedido aceito', list: 'PEDIDOS · HOJE', r0: 'Clássico · Ana', r2: 'Batata · Caio', cli: 'Pedro', ok: 'ACEITO', who2: 'COZINHA', r0h: '18:30', r2h: '19:15' },
    clinica: { biz: 'Clínica Aurora', q1: 'Qual consulta?', s0: 'Clínico geral', p0: 'R$ 180', s1: 'Dermatologia', p1: 'R$ 250', s2: 'Nutrição', p2: 'R$ 200',
      q2: 'Escolha o horário', day: 'SEX · 14 DEZ', h: ['08:00', '09:30', '14:30', '15:30', '16:30', '17:30'], when: 'Sex, 14:30', who: 'Dra. Helena',
      okh: 'Consulta confirmada', list: 'AGENDA · SEX 14 DEZ', r0: 'Clínico · Marta', r2: 'Nutrição · João', cli: 'Paula', ok: 'CONFIRMADO', who2: 'DRA. HELENA', r0h: '09:30', r2h: '16:30' },
    estetica: { biz: 'Studio Lumi', q1: 'Qual procedimento?', s0: 'Sobrancelha', p0: 'R$ 60', s1: 'Limpeza de pele', p1: 'R$ 150', s2: 'Massagem', p2: 'R$ 120',
      q2: 'Escolha o horário', day: 'SÁB · 15 DEZ', h: ['09:00', '10:30', '13:00', '14:30', '16:00', '17:30'], when: 'Sáb, 13:00', who: 'com Júlia',
      okh: 'Confirmado', list: 'AGENDA · SÁB 15 DEZ', r0: 'Sobrancelha · Bia', r2: 'Massagem · Lia', cli: 'Carla', ok: 'CONFIRMADO', who2: 'JÚLIA', r0h: '10:30', r2h: '16:00' },
    loja: { biz: 'Casa Ateliê', q1: 'Qual produto?', s0: 'Vela aromática', p0: 'R$ 59', s1: 'Kit presente', p1: 'R$ 129', s2: 'Difusor', p2: 'R$ 89',
      q2: 'Quando entregar?', day: 'SÁB · 15 DEZ', h: ['08–10h', '10–12h', '12–14h', '14–16h', '16–18h', '18–20h'], when: 'Entrega sáb, 12–14h', who: 'pedido #2041',
      okh: 'Pedido separado', list: 'PEDIDOS · SÁB 15 DEZ', r0: 'Vela · Rita', r2: 'Difusor · Leo', cli: 'Marina', ok: 'SEPARADO', who2: '#2041', r0h: '08–10h', r2h: '16–18h' }
  };
  var setT = function (k, v) { st.querySelectorAll('[data-t="' + k + '"]').forEach(function (el) { el.textContent = v; }); };
  var applySeg = function (key) {
    var s = SEG[key];
    ['biz', 'q1', 's0', 'p0', 's1', 'p1', 's2', 'p2', 'q2', 'day', 'when', 'who', 'okh', 'list', 'r0', 'r2', 'cli', 'ok', 'who2', 'r0h', 'r2h'].forEach(function (k) { setT(k, s[k]); });
    s.h.forEach(function (h, i) { setT('h' + i, h); });
    setT('biz2', s.biz); setT('s1b', s.s1); setT('s1c', s.s1); setT('h2b', s.h[2]);
    return s;
  };

  /* Linha âmbar entre o botão do celular e o novo item do painel */
  var path = st.querySelector('[data-wire-path]'), dot = st.querySelector('[data-wire-dot]'), svg = st.querySelector('[data-wire]');
  var phone = st.querySelector('.phone'), send = st.querySelector('.ph-send'), row = st.querySelector('.rows li.new'), panel = st.querySelector('.panel');
  var drawWire = function () {
    var o = svg.getBoundingClientRect(), a = send.getBoundingClientRect(), p = phone.getBoundingClientRect(), pn = panel.getBoundingClientRect(), r = row.getBoundingClientRect();
    var dpath;
    if (pn.top > p.bottom - 4) { // empilhado (mobile): desce do celular ao painel
      var x1 = p.left + p.width / 2 - o.left, y1 = p.bottom - o.top, x2 = pn.left + pn.width * .3 - o.left, y2 = pn.top - o.top, m = (y2 - y1) / 2;
      dpath = 'M' + x1 + ',' + y1 + ' C' + x1 + ',' + (y1 + m) + ' ' + x2 + ',' + (y2 - m) + ' ' + x2 + ',' + y2;
    } else {
      var sx = p.right - o.left, sy = a.top + a.height / 2 - o.top, ex = pn.left - o.left, ey = r.top + 22 - o.top, h = (ex - sx) / 1.6;
      dpath = 'M' + sx + ',' + sy + ' C' + (sx + h) + ',' + sy + ' ' + (ex - h) + ',' + ey + ' ' + ex + ',' + ey;
    }
    path.setAttribute('d', dpath);
    st.style.setProperty('--len', Math.ceil(path.getTotalLength()) + 1);
  };
  var runDot = function () {
    if (reduce.matches) return;
    var L = path.getTotalLength(), t0 = performance.now(), dur = 1600;
    var tick = function (now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3), pt = path.getPointAtLength(L * e);
      dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); dot.style.opacity = k < .95 ? 1 : 0;
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  /* Linha do tempo (≈12 s): cliente → solicitação → conexão → gestão → assinatura */
  var T = [1000, 2200, 3200, 4200, 5900, 7600, 8600, 9800], END = 12000;
  var kT = st.querySelector('.k-today'), kP = st.querySelector('.k-pend'), kC = st.querySelector('.k-conf');
  var num = function (el, v, bump) { if (el.textContent !== String(v)) { el.textContent = v; if (bump) { el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); } } };
  var step = -1;
  var render = function (n, animate) {
    for (var i = 1; i <= 8; i++) st.classList.toggle('s' + i, i <= n);
    num(kT, n >= 5 ? 8 : 7, animate); num(kP, n === 5 ? 1 : 0, animate); num(kC, n >= 6 ? 8 : 7, animate);
    if (animate && n === 4 && step < 4) runDot();
    step = n;
  };

  var playBtn = st.querySelector('[data-play]'), live = st.querySelector('[data-live]');
  var t = 0, last = 0, playing = false, userPaused = false, visible = true, raf = 0;
  var loop = function (now) {
    t += now - last; last = now;
    var n = 0; while (n < T.length && t >= T[n]) n++;
    if (n !== step) render(n, true);
    if (t >= END) { stop(); setBtn(); return; }
    raf = requestAnimationFrame(loop);
  };
  var start = function () { if (playing || !visible || userPaused) return; playing = true; last = performance.now(); raf = requestAnimationFrame(loop); };
  var stop = function () { playing = false; cancelAnimationFrame(raf); };
  var setBtn = function () {
    var paused = userPaused || t >= END;
    playBtn.textContent = paused ? '▶' : '❚❚';
    playBtn.setAttribute('aria-label', paused ? 'Reproduzir animação' : 'Pausar animação');
  };
  var restart = function () { stop(); t = 0; step = -1; render(0, false); userPaused = false; drawWire(); start(); setBtn(); };

  playBtn.addEventListener('click', function () {
    if (t >= END) { restart(); return; }
    userPaused = !userPaused; if (userPaused) stop(); else start(); setBtn();
  });
  st.querySelector('[data-restart]').addEventListener('click', restart);

  st.querySelectorAll('[data-seg]').forEach(function (b) {
    b.addEventListener('click', function () {
      st.querySelectorAll('[data-seg]').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      var s = applySeg(b.dataset.seg);
      live.textContent = 'Exemplo ' + b.textContent + ': ' + s.s1 + ', ' + s.when + '. O pedido chega ao painel e é confirmado.';
      if (reduce.matches) { render(8, false); drawWire(); } else restart();
    });
  });

  // Pausa fora da tela
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) start(); else stop(); }, { threshold: .25 }).observe(st);
  }
  window.addEventListener('resize', drawWire);
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(drawWire);

  // Primeiro quadro: o HTML já vem no estado final (bonito sem JS). Com movimento reduzido ele fica assim.
  drawWire();
  if (reduce.matches) { t = END; render(8, false); setBtn(); }
  else restart();
})();
