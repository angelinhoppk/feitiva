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
    todos('[data-rv], [data-rvs] > *').forEach(function (el) {
      if (el.getBoundingClientRect().top < innerHeight) return;
      if (el.parentNode.hasAttribute('data-rvs')) el.style.setProperty('--i', [].indexOf.call(el.parentNode.children, el));
      el.classList.add('rv'); io.observe(el);
    });
  }

  /* Vídeos: só carregam perto da tela e só tocam quando aparecem */
  var vids = todos('video[data-src]');
  var tocar = function (v) { if (v.visivel && !v.hasAttribute('data-segura') && !window.feitivaPausa && !calmo) { var p = v.play(); if (p) p.catch(function () {}); } else v.pause(); };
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

  /* Botão de pausa: vitrine, demonstração e vídeos */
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

  /* Abertura: a vitrine troca de site, de cor e de frase. Passa sozinha até a pessoa escolher um ramo. */
  var vit = d.querySelector('[data-vitrine]');
  if (vit) (function () {
    var bts = todos('[data-ramo]'), troca = d.querySelector('.troca'), nome = d.querySelector('.legenda strong'), tipo = d.querySelector('.legenda span span'), abrir = d.querySelector('[data-abrir]');
    var quadros = todos('[data-quadro]', vit), auto = !calmo, tempo = 0, naTela = true, atual = 0, disse = false;
    // cada site fica parado na primeira tela por um instante antes de rolar
    var espera = 0;
    var comecar = function () { todos('video', vit).forEach(function (v) { v.pause(); }); clearTimeout(espera); espera = setTimeout(tocarAtual, 1700); };
    var tocarAtual = function () { todos('video', vit).forEach(function (v) { if (naTela && !window.feitivaPausa && !calmo) { var p = v.play(); if (p) p.catch(function () {}); } else v.pause(); }); };
    var visivel = function (q) { return q.offsetWidth > 0; };
    var arquivo = function (b, q) { return '/assets/clipes/' + b.dataset.ramo + q.dataset.quadro; };
    var montar = function (b, q) {
      var v = d.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true;
      v.poster = arquivo(b, q) + '.webp'; v.preload = 'auto'; if (!calmo) v.src = arquivo(b, q) + '.mp4';
      return v;
    };
    var ir = function (n) {
      if (n === atual && disse) return;
      var outro = n !== atual; atual = n; disse = true; // a primeira troca muda só a frase, de "sua empresa" para o ramo
      var b = bts[n];
      bts.forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
      // a lista de ramos acompanha a troca sem mexer na rolagem da página
      var l = b.parentNode; l.scrollTo({ left: b.offsetLeft - l.offsetLeft - 20, behavior: calmo ? 'auto' : 'smooth' });
      d.body.dataset.site = b.dataset.ramo;
      troca.classList.remove('entra'); troca.classList.add('sai');
      setTimeout(function () { troca.firstElementChild.textContent = bts[atual].dataset.frase; troca.classList.remove('sai'); troca.classList.add('entra'); }, calmo ? 0 : 320);
      nome.textContent = b.dataset.nome; tipo.textContent = b.dataset.tipo; abrir.href = b.dataset.url;
      if (outro) quadros.filter(visivel).forEach(function (q) {
        var v = montar(b, q), velhos = todos('video', q); v.className = 'nova'; q.appendChild(v);
        setTimeout(function () { velhos.forEach(function (x) { x.removeAttribute('src'); x.load(); x.remove(); }); }, 1150);
      });
      if (outro) comecar();
    };
    var agendar = function () {
      clearTimeout(tempo);
      if (auto && naTela && !window.feitivaPausa) tempo = setTimeout(function () { ir(disse ? (atual + 1) % bts.length : 0); agendar(); }, disse ? 6000 : 3000);
    };
    bts.forEach(function (b, i) { b.addEventListener('click', function () { auto = false; clearTimeout(tempo); ir(i); }); });
    if (!calmo) quadros.filter(visivel).forEach(function (q) { q.querySelector('video').src = arquivo(bts[0], q) + '.mp4'; });
    new IntersectionObserver(function (e) { naTela = e[0].isIntersecting; if (naTela) comecar(); else tocarAtual(); agendar(); }).observe(vit);
    aoPausar.push(function () { tocarAtual(); agendar(); });
    // o topo usa a cor da vitrine só enquanto ela está na tela
    new IntersectionObserver(function (e) { d.body.classList.toggle('passou', !e[0].isIntersecting); }, { rootMargin: '-76px 0px 0px 0px' }).observe(d.querySelector('.hero'));
  })();

  /* Da conversa ao site no ar: quatro etapas. No computador a rolagem conduz; no celular elas passam
     sozinhas uma vez, e a pessoa pode tocar em qualquer uma. */
  var feito = d.querySelector('[data-feito]');
  if (feito) (function () {
    var mesa = feito.querySelector('.mesa'), lis = todos('.passos li', feito), filmes = todos('video', mesa), atual = -1, tempo = 0, auto = !calmo, naTela = false;
    var largo = matchMedia('(min-width:1001px) and (min-height:700px)');
    var ir = function (n) {
      if (n === atual) return; atual = n;
      mesa.dataset.etapa = n + 1;
      lis.forEach(function (li, i) { li.classList.toggle('on', i === n); li.querySelector('button').setAttribute('aria-expanded', i === n); });
      filmes.forEach(function (v) { v.toggleAttribute('data-segura', n !== 3); if (n === 3) { try { v.currentTime = 0; } catch (e) {} } tocar(v); });
    };
    var preso = function () { return !calmo && largo.matches; };
    var curso = function () { return feito.offsetHeight - innerHeight; };
    var topo = function () { return feito.getBoundingClientRect().top; };
    var ler = function () { if (preso()) ir(Math.max(0, Math.min(3, Math.floor(-topo() / curso() * 4)))); };
    var seguir = function () {
      clearTimeout(tempo);
      if (!preso() && auto && naTela && !window.feitivaPausa && atual < 3) tempo = setTimeout(function () { ir(atual + 1); seguir(); }, 4000);
    };
    var arrumar = function () { feito.classList.toggle('preso', preso()); ler(); seguir(); };
    mesa.classList.toggle('viva', !calmo);
    ir(0); arrumar(); largo.addEventListener('change', arrumar);
    // esta seção muda de altura ao ligar: quem chega por um link como /#contato precisa ser levado de novo ao lugar certo
    var alvo = location.hash.length > 1 && d.getElementById(location.hash.slice(1));
    if (alvo) addEventListener('load', function () { alvo.scrollIntoView({ behavior: 'instant' }); }, { once: true });
    addEventListener('scroll', ler, { passive: true });
    lis.forEach(function (li, i) {
      li.querySelector('button').addEventListener('click', function () {
        auto = false; clearTimeout(tempo);
        if (preso()) scrollTo({ top: scrollY + topo() + curso() * (i + .5) / 4, behavior: 'smooth' }); else ir(i);
      });
    });
    new IntersectionObserver(function (e) { naTela = e[0].isIntersecting; seguir(); }, { threshold: .5 }).observe(mesa);
    aoPausar.push(seguir);
  })();

  /* O retrato desliza de leve com a rolagem */
  var ret = d.querySelector('.retrato');
  if (ret && !calmo) {
    var pend = false, mover = function () { pend = false; var r = ret.getBoundingClientRect(); ret.style.setProperty('--p', Math.max(0, Math.min(1, (innerHeight - r.top) / (innerHeight + r.height))).toFixed(3)); };
    addEventListener('scroll', function () { if (!pend) { pend = true; requestAnimationFrame(mover); } }, { passive: true }); mover();
  }

  /* Demonstração de agenda: o cliente pede no celular, o pedido entra na agenda e é confirmado.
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
      var ev = linha.querySelector('.ev'); ev.classList.add('sim'); ev.innerHTML = 'Rafael Alves<span>Confirmado</span>';
      tit.textContent = 'Horário confirmado'; mudar('ok');
      if (!auto) denovo.focus({ preventScroll: true });
    };
    var enviar = function () {
      if (!esc || fase !== 'escolha') return;
      var de = pedirB.getBoundingClientRect(), li = linhaDe(esc), pousar = function () {
        linha = li.children[1]; linha.innerHTML = '<div class="ev novo">Rafael Alves<button type="button">Confirmar</button></div>';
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

    var livres = ['15:00', '18:00', '09:00', '14:00'], volta = 0, naTela = false;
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
  var finish = function (data, indicou) {
    var t = 'Olá! Sou ' + data.name + ' e acabei de enviar um pedido pelo site da Feitiva.' + (data.message ? '\n\n' + data.message : '') + (indicou ? '\n\nQuem me indicou: ' + indicou : '');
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
    var indicou = el('referral').value.trim();
    if (el('website').value) { finish(data, indicou); return; } // campo invisível: só robô preenche
    data.origin = { page: location.pathname, referrer: d.referrer || '', utm_source: p.get('utm_source') || '', utm_medium: p.get('utm_medium') || '', utm_campaign: p.get('utm_campaign') || '' };
    if (indicou) data.origin.indicacao = indicou; // vai dentro de origin: a tabela não tem coluna própria
    btn.disabled = true; say('Enviando…');
    // o pedido fica gravado no banco; o aviso por e-mail sai em paralelo e, se falhar, não atrapalha quem enviou
    var aviso = fetch('/api/pedido.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive: true }).then(function (r) { return r.ok; }, function () { return false; });
    fetch(f.dataset.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: f.dataset.key, Prefer: 'return=minimal' },
      body: JSON.stringify(data)
    }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
    }).catch(function (e) {
      // sem o banco, o pedido ainda vale se o e-mail saiu
      return aviso.then(function (ok) { if (!ok) throw e; });
    }).then(function () {
      say(''); finish(data, indicou);
    }).catch(function () {
      say('O pedido não foi enviado. Tente de novo ou chame no WhatsApp.', true);
    }).then(function () { btn.disabled = false; });
  });
})();
