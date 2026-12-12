(function () {
  var d = document, root = d.documentElement;
  // header border on scroll
  var h = d.querySelector('.hdr');
  var onS = function () { h && h.classList.toggle('scrolled', window.scrollY > 8); };
  window.addEventListener('scroll', onS, { passive: true }); onS();

  // mobile menu: aria-expanded, focus trap (logo + button + menu), Esc, close on link/resize, scroll restore
  var b = d.querySelector('.menu-btn'), m = d.getElementById('mmenu'), mq = window.matchMedia('(max-width:900px)');
  if (b && m) {
    var logo = d.querySelector('.hdr .logo');
    var outside = [d.querySelector('main'), d.querySelector('footer'), d.querySelector('.skip')];
    var isOpen = function () { return b.getAttribute('aria-expanded') === 'true'; };
    var set = function (open, refocus) {
      b.setAttribute('aria-expanded', open); m.hidden = !open;
      b.querySelector('.sr').textContent = open ? 'Fechar menu' : 'Abrir menu';
      root.style.overflow = open ? 'hidden' : '';
      outside.forEach(function (el) { if (el) el.inert = open; });
      if (open) { var f = m.querySelector('a'); f && f.focus(); } else if (refocus) b.focus();
    };
    b.addEventListener('click', function () { set(!isOpen(), true); });
    m.addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (!a) return;
      set(false, false);
      // never leave focus inside the now-hidden menu
      var id = a.hash && a.pathname === location.pathname ? a.hash.slice(1) : '', t = id && d.getElementById(id);
      if (t) { t.setAttribute('tabindex', '-1'); setTimeout(function () { t.focus({ preventScroll: true }); }, 0); }
      else b.focus();
    });
    d.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') { e.preventDefault(); set(false, true); return; }
      if (e.key === 'Tab') {
        var f = [logo, b].concat([].slice.call(m.querySelectorAll('a'))).filter(Boolean), i = f.indexOf(d.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
      }
    });
    var onMq = function () {
      if (mq.matches || !isOpen()) return;
      var inside = m.contains(d.activeElement) || d.activeElement === b;
      set(false, false);
      if (inside) { var n = d.querySelector('.nav a'); (n || logo).focus(); }
    };
    mq.addEventListener ? mq.addEventListener('change', onMq) : mq.addListener(onMq);
  }

  // live previews: real site rendered at full size, scaled into its frame
  var fit = function (box) {
    var f = box.querySelector('iframe'); if (!f) return;
    var w = +box.dataset.w, hh = +box.dataset.h;
    f.style.width = w + 'px'; f.style.height = hh + 'px'; f.style.transform = 'scale(' + (box.clientWidth / w) + ')';
  };
  var fitAll = function () { [].forEach.call(d.querySelectorAll('.live'), fit); };
  var ro = 'ResizeObserver' in window ? new ResizeObserver(function (es) { es.forEach(function (e) { fit(e.target); }); }) : null;
  var raf = 0;
  window.addEventListener('resize', function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(fitAll); });
  window.addEventListener('load', fitAll);
  [].forEach.call(d.querySelectorAll('.live'), function (x) { fit(x); ro && ro.observe(x); });

  // posters: live preview only when asked; closable; the direct link stays visible
  // (a cross-origin iframe's load event cannot prove the page rendered, so no error detection is claimed)
  var openPreview = function (p) {
    var saved = p.innerHTML, src = p.dataset.src;
    var f = d.createElement('iframe');
    f.src = src; f.title = p.dataset.title; f.setAttribute('scrolling', 'no'); f.tabIndex = -1;
    f.addEventListener('load', function () { fit(p); });
    var bar = d.createElement('div'); bar.className = 'pv-bar';
    var close = d.createElement('button'); close.type = 'button'; close.className = 'pv-close'; close.textContent = 'Fechar prévia';
    var a = d.createElement('a'); a.className = 'pv-open'; a.href = src; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Abrir o site ↗';
    bar.appendChild(a); bar.appendChild(close);
    p.innerHTML = ''; p.classList.add('live', 'on'); p.appendChild(f); p.appendChild(bar);
    fit(p); ro && ro.observe(p); close.focus();
    close.addEventListener('click', function () {
      ro && ro.unobserve(p);
      p.classList.remove('live', 'on'); p.innerHTML = saved;
      var pv = p.querySelector('.pv'); pv && pv.focus();
    });
  };
  d.addEventListener('click', function (e) {
    var btn = e.target.closest('.poster .pv'); if (btn) openPreview(btn.parentNode);
  });

  // reveal on scroll
  var rv = d.querySelectorAll('[data-rv]');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('on'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    rv.forEach(function (el) { io.observe(el); });
  } else rv.forEach(function (el) { el.classList.add('on'); });
  // fail-safe: nothing stays hidden if the observer never fires
  window.addEventListener('load', function () { setTimeout(function () { rv.forEach(function (el) { el.classList.add('on'); }); }, 2500); });

  // project index: the preview pane follows the hovered/focused row (all info stays in the row itself)
  var pvf = d.querySelector('.ix-frame'), pvc = d.querySelector('.ix-cap');
  var showRow = function (r) {
    if (!pvf || !r) return;
    [].forEach.call(d.querySelectorAll('.ix-row.is-on'), function (x) { x.classList.remove('is-on'); });
    r.classList.add('is-on');
    pvf.innerHTML = r.querySelector('.ix-th').innerHTML;
    pvc.textContent = r.querySelector('.ix-nm').textContent + ' · ' + r.querySelector('.ix-st').textContent;
  };
  [].forEach.call(d.querySelectorAll('.ix-row'), function (r) {
    r.addEventListener('mouseenter', function () { showRow(r); });
    r.addEventListener('focusin', function () { showRow(r); });
  });

  // project filter
  var fb = d.querySelectorAll('[data-filter]');
  if (fb.length) {
    var items = d.querySelectorAll('.pitem,.ix-row');
    // counts come from data-cats, so they never drift from the list
    fb.forEach(function (x) {
      var n = x.querySelector('span'), k = x.dataset.filter;
      if (n) n.textContent = k === 'todos' ? items.length : [].filter.call(items, function (it) { return it.dataset.cats.split(' ').indexOf(k) >= 0; }).length;
    });
    var apply = function (key, push) {
      fb.forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.filter === key); });
      items.forEach(function (it) { it.hidden = key !== 'todos' && it.dataset.cats.split(' ').indexOf(key) < 0; });
      var vis = d.querySelectorAll('.pitem:not([hidden]),.ix-row:not([hidden])');
      var st = d.getElementById('fstatus'); if (st) st.textContent = vis.length + (vis.length === 1 ? ' projeto' : ' projetos');
      showRow(d.querySelector('.ix-row:not([hidden])'));
      if (push) history.replaceState(null, '', key === 'todos' ? location.pathname : '#' + key);
    };
    fb.forEach(function (x) { x.addEventListener('click', function () { apply(x.dataset.filter, true); }); });
    var start = location.hash.slice(1);
    apply([].some.call(fb, function (x) { return x.dataset.filter === start; }) ? start : 'todos', false);
  }

  // contact form: same behaviour as the production site (config in /assets/js/config.js)
  var form = d.querySelector('[data-contact-form]');
  if (form) {
    var cfg = window.FEITIVA_SITE_CONFIG || {}, email = (cfg.contact && cfg.contact.email) || '';
    var endpoint = cfg.form && typeof cfg.form.endpointUrl === 'string' ? cfg.form.endpointUrl.trim() : '';
    var mode = /^https:\/\//.test(endpoint) ? 'endpoint' : email ? 'email' : 'none';
    var statusEl = form.querySelector('[data-form-status]'), submit = form.querySelector('[data-submit]');
    var setStatus = function (msg, type) { statusEl.textContent = msg; statusEl.className = 'form-status' + (type ? ' is-' + type : ''); };
    if (mode === 'email') submit.textContent = 'Preparar e-mail';
    if (mode === 'none') setStatus('O envio por este formulário ainda não está ativo.');
    var rules = {
      name: function (v) { return v.length >= 2 ? '' : 'Informe seu nome.'; },
      company: function (v) { return v.length >= 2 ? '' : 'Informe o nome da empresa.'; },
      email: function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Informe um e-mail válido, como nome@empresa.com.br.'; },
      projectType: function (v) { return v ? '' : 'Escolha o tipo de projeto.'; },
      message: function (v) { return v.length >= 10 ? '' : 'Descreva a necessidade em pelo menos uma frase.'; }
    };
    var inputs = [].filter.call(form.querySelectorAll('input[name],select[name],textarea[name]'), function (el) { return el.name in rules; });
    var check = function (el) {
      var msg = rules[el.name](el.value.trim()), err = d.getElementById(el.id + '-error');
      el.closest('.field').classList.toggle('has-error', !!msg); if (err) err.textContent = msg;
      if (msg) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', err.id); } else el.removeAttribute('aria-invalid');
      return !msg;
    };
    inputs.forEach(function (el) {
      el.addEventListener('blur', function () { if (el.value.trim()) check(el); });
      el.addEventListener('input', function () { if (el.closest('.field').classList.contains('has-error')) check(el); });
    });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var bad = inputs.filter(function (el) { return !check(el); });
      if (bad.length) { bad[0].focus(); setStatus('Revise os campos destacados.', 'error'); return; }
      var data = {}; inputs.forEach(function (el) { data[el.name] = el.value.trim(); });
      // honeypot: humans never fill it; drop the submission quietly in every mode
      if (form.querySelector('#cf-website').value) { form.reset(); setStatus('Mensagem recebida.', 'success'); return; }
      if (mode === 'none') { setStatus('O envio por este formulário ainda não está ativo.', 'error'); return; }
      if (mode === 'email') {
        var subject = 'Novo projeto: ' + data.projectType + ' | ' + data.company;
        var body = ['Nome: ' + data.name, 'Empresa: ' + data.company, 'E-mail: ' + data.email, 'Tipo de projeto: ' + data.projectType, '', data.message].join('\n');
        window.location.href = 'mailto:' + email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
        setStatus('Preparamos a mensagem para o seu aplicativo de e-mail. Se ele não abrir, escreva para ' + email + ' ou chame no WhatsApp.', 'success');
        return;
      }
      submit.disabled = true; setStatus('Enviando mensagem...');
      fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({}, data, { source: 'site-feitiva' })) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); form.reset(); setStatus('Mensagem enviada. Retornaremos pelo e-mail informado.', 'success'); })
        .catch(function () { setStatus(email ? 'Não foi possível enviar agora. Tente novamente ou escreva para ' + email + '.' : 'Não foi possível enviar agora. Tente novamente em alguns minutos.', 'error'); })
        .then(function () { submit.disabled = false; });
    });
  }

  // only now hide/animate things that depend on this script
  root.classList.add('ready');
})();
