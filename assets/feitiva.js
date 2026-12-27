/* Feitiva: movimento da página, menu do celular e formulário. Sem dependências. */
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

  var calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var todos = function (q, el) { return [].slice.call((el || d).querySelectorAll(q)); };
  d.documentElement.classList.add('js');

  /* Entrada das seções */
  if (!calmo && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    todos('main h2:not(.fixo), [data-rv], [data-rvs] > *').forEach(function (el) {
      if (el.getBoundingClientRect().top < innerHeight) return;
      if (el.parentNode.hasAttribute('data-rvs')) el.style.setProperty('--i', [].indexOf.call(el.parentNode.children, el));
      el.classList.add('rv'); io.observe(el);
    });
  }

  /* Vídeos: só carregam perto da tela e só tocam quando aparecem */
  var vids = todos('video[data-src]');
  var tocar = function (v) { if (v.visivel && !window.feitivaPausa && !calmo) { var p = v.play(); if (p) p.catch(function () {}); } else v.pause(); };
  if (vids.length && 'IntersectionObserver' in window) {
    var iv = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var v = e.target; v.visivel = e.intersectionRatio > .35;
        if (e.isIntersecting && !v.src && !calmo) v.src = v.dataset.src;
        tocar(v);
      });
    }, { rootMargin: '200px', threshold: [0, .36] });
    vids.forEach(function (v) { iv.observe(v); });
  }

  /* Botão único de pausa: céu, abertura e vídeos */
  var aoPausar = [];
  todos('[data-pausa]').forEach(function (b) {
    if (calmo) { b.hidden = true; return; }
    b.hidden = false;
    b.addEventListener('click', function () {
      window.feitivaPausa = !window.feitivaPausa;
      todos('[data-pausa]').forEach(function (x) {
        x.querySelector('span').textContent = window.feitivaPausa ? 'Retomar movimento' : 'Pausar movimento';
        x.querySelector('path').setAttribute('d', window.feitivaPausa ? 'M2 1l11 6-11 6z' : 'M2 1h3v12H2zM9 1h3v12H9z');
      });
      vids.forEach(tocar); aoPausar.forEach(function (fn) { fn(); });
    });
  });

  /* Trilho de projetos */
  todos('[data-rail]').forEach(function (r) {
    var passo = function (s) { r.scrollBy({ left: s * (r.firstElementChild.offsetWidth + 26), behavior: calmo ? 'auto' : 'smooth' }); };
    var ant = d.querySelector('[data-ant]'), prox = d.querySelector('[data-prox]');
    ant.addEventListener('click', function () { passo(-1); }); prox.addEventListener('click', function () { passo(1); });
    var fim = function () { ant.disabled = r.scrollLeft < 8; prox.disabled = r.scrollLeft > r.scrollWidth - r.clientWidth - 8; };
    r.addEventListener('scroll', fim, { passive: true }); fim();
  });

  /* Conversa que se escreve sozinha */
  var chat = d.querySelector('.chat');
  if (chat) {
    var falas = todos('li', chat), mostrar = function () { falas.forEach(function (li, i) { setTimeout(function () { li.classList.add('on'); }, calmo ? 0 : i * 520); }); };
    if ('IntersectionObserver' in window && !calmo) {
      var ic = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { ic.disconnect(); mostrar(); } }, { threshold: .25 });
      ic.observe(chat);
    } else mostrar();
  }

  /* Painel que troca conforme a rolagem */
  var telas = todos('.tour-v div'), textos = todos('.tour-t > li');
  if (telas.length) {
    var ver = function (n) { telas.forEach(function (t, i) { t.classList.toggle('on', i === n); t.classList.toggle('foi', i < n); }); };
    var it = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) ver(textos.indexOf(e.target)); }); }, { rootMargin: '-55% 0px -44% 0px' });
    textos.forEach(function (t) { it.observe(t); });
  }

  /* Cenas ligadas à rolagem: amanhecer e site da Lidiane */
  var manha = d.querySelector('.manha'), vit = d.querySelector('.vitrine');
  if (!calmo && (manha || vit)) {
    var lim = function (x) { return Math.max(0, Math.min(1, x)); }, avisos = todos('.avisos li');
    var suave = function (x) { return 1 - Math.pow(1 - lim(x), 3); };
    var pend = false, cena = function () {
      pend = false;
      if (manha) {
        var r = manha.getBoundingClientRect(), p = -r.top / (r.height - innerHeight);
        manha.style.setProperty('--a', suave((p + .35) / .7).toFixed(3));
        avisos.forEach(function (li, i) { li.style.setProperty('--k', suave((p - .3 - i * .13) / .26).toFixed(3)); });
      }
      if (vit) { var v = vit.getBoundingClientRect(); vit.style.setProperty('--p', (lim((innerHeight - v.top) / (innerHeight + v.height)) * 100).toFixed(2)); }
    };
    var pedir = function () { if (!pend) { pend = true; requestAnimationFrame(cena); } };
    addEventListener('scroll', pedir, { passive: true }); addEventListener('resize', pedir); cena();
  }

  /* Hora do visitante na abertura */
  var agora = d.querySelector('[data-agora]');
  if (agora) {
    var n = new Date(), hh = n.getHours();
    if (hh >= 19 || hh < 7) agora.textContent += ' Agora são ' + hh + 'h' + ('0' + n.getMinutes()).slice(-2) + ': um paciente seu pode estar procurando horário.';
  }

  /* Abertura: o paciente pede no celular, o pedido entra na agenda e é confirmado.
     Toca sozinha até a pessoa mexer; daí em diante quem manda é ela. */
  var palco = d.querySelector('[data-stage]');
  if (palco) (function (st) {
    var bts = todos('.slots button', st), pedirB = st.querySelector('[data-pedir]'), denovo = st.querySelector('[data-denovo]');
    var tit = st.querySelector('[data-tit]'), sub = st.querySelector('[data-sub]'), cont = st.querySelector('[data-cont]'), dica = d.querySelector('[data-dica]');
    // próxima terça, quarta ou quinta, com pelo menos dois dias de folga
    var dia = new Date(); dia.setDate(dia.getDate() + 2); while (dia.getDay() < 2 || dia.getDay() > 4) dia.setDate(dia.getDate() + 1);
    var nome = dia.toLocaleDateString('pt-BR', { weekday: 'long' }).replace('-feira', ''), data = dia.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' });
    nome = nome.charAt(0).toUpperCase() + nome.slice(1);
    todos('[data-dia]', st).forEach(function (e) { e.textContent = nome + ', ' + data; });
    var esc = null, fase = '', auto = !calmo, fila = [], linha = null;
    var linhaDe = function (h) { return st.querySelector('.linhas li[data-h="' + h + '"]'); };
    var limpar = function () { fila.forEach(clearTimeout); fila = []; };
    var mudar = function (x) { fase = x; st.dataset.fase = x; cont.textContent = x === 'enviado' ? 1 : 0; };
    var toque = function (b) { b.classList.remove('toque'); void b.offsetWidth; b.classList.add('toque'); };
    var escolher = function (h) { esc = h; bts.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.h === h); }); };
    var zerar = function () {
      if (linha) { linha.innerHTML = '<span class="livre">Livre</span>'; linha = null; }
      escolher(null); mudar('escolha');
    };
    var confirmar = function () {
      if (fase !== 'enviado') return;
      var ev = linha.querySelector('.ev'); ev.classList.add('sim'); ev.innerHTML = 'Marina Alves<span>Confirmado</span>';
      tit.textContent = 'Consulta confirmada'; mudar('ok');
      if (!auto) denovo.focus({ preventScroll: true });
    };
    var enviar = function () {
      if (!esc || fase !== 'escolha') return;
      var de = pedirB.getBoundingClientRect(), li = linhaDe(esc), pousar = function () {
        linha = li.children[1]; linha.innerHTML = '<div class="ev novo">Marina Alves<button type="button">Confirmar</button></div>';
        linha.querySelector('button').addEventListener('click', function () { if (auto) assumir(); confirmar(); });
        mudar('enviado');
      };
      tit.textContent = 'Pedido enviado'; sub.textContent = nome + ', às ' + esc;
      st.dataset.fase = 'enviado'; fase = 'voando';
      var pa = li.getBoundingClientRect();
      if (calmo || !st.animate || pa.top > innerHeight + 200) { pousar(); return; }
      var v = d.createElement('div'); v.className = 'voo'; v.setAttribute('aria-hidden', 'true'); v.textContent = nome + ', ' + esc; d.body.appendChild(v);
      var x1 = de.left + de.width / 2 - v.offsetWidth / 2, y1 = de.top, x2 = pa.left + 60, y2 = pa.top + 6;
      var T = function (x, y, s) { return 'translate(' + x + 'px,' + y + 'px) scale(' + s + ')'; };
      v.animate([{ transform: T(x1, y1, .7) }, { transform: T((x1 + x2) / 2, Math.min(y1, y2) - 70, 1.12), offset: .5 }, { transform: T(x2, y2, .8) }], { duration: 850, easing: 'cubic-bezier(.5,0,.2,1)' }).onfinish = function () { v.remove(); if (fase === 'voando') pousar(); };
    };
    var assumir = function () { if (!auto) return; auto = false; limpar(); if (dica) dica.textContent = 'Agora é com você: escolha um horário e veja a agenda mudar.'; };
    bts.forEach(function (b) { b.addEventListener('click', function () { assumir(); if (fase === 'escolha') { escolher(b.dataset.h); toque(b); } }); });
    pedirB.addEventListener('click', function () { assumir(); if (!esc) { escolher('15:00'); } enviar(); });
    denovo.addEventListener('click', function () { assumir(); zerar(); bts[0].focus({ preventScroll: true }); });

    var livres = ['15:00', '18:00', '09:00', '14:00'], volta = 0, naTela = true;
    var ciclo = function () {
      limpar(); if (!auto || window.feitivaPausa || !naTela) return;
      var h = livres[volta++ % livres.length], q = function (ms, fn) { fila.push(setTimeout(fn, ms)); };
      zerar();
      q(1100, function () { var b = bts.filter(function (x) { return x.dataset.h === h; })[0]; escolher(h); toque(b); });
      q(2100, function () { toque(pedirB); enviar(); });
      q(4700, function () { if (linha) toque(linha.querySelector('button')); });
      q(5000, confirmar);
      q(8600, ciclo);
    };
    zerar();
    if (auto) {
      new IntersectionObserver(function (e) { var on = e[0].isIntersecting; if (on !== naTela) { naTela = on; if (on) ciclo(); else limpar(); } }).observe(st);
      aoPausar.push(function () { if (window.feitivaPausa) limpar(); else ciclo(); });
      setTimeout(ciclo, 900);
    }
  })(palco);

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
