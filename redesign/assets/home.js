/* Feitiva — home do redesign (fase 08): abas, processo, formulário e entrada das seções. Sem dependências. */
(function () {
  'use strict';
  var d = document, reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Abas acessíveis (setas, Home e End) */
  var tabs = function (list, onSelect) {
    var bs = [].slice.call(list.querySelectorAll('[role=tab]'));
    var sel = function (b, focus) {
      bs.forEach(function (x) { var on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; });
      onSelect(b, bs.indexOf(b)); if (focus) b.focus();
    };
    bs.forEach(function (b, i) {
      b.addEventListener('click', function () { sel(b); });
      b.addEventListener('keydown', function (e) {
        var k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (k) { e.preventDefault(); sel(bs[(i + k + bs.length) % bs.length], true); }
        if (e.key === 'Home') { e.preventDefault(); sel(bs[0], true); }
        if (e.key === 'End') { e.preventDefault(); sel(bs[bs.length - 1], true); }
      });
    });
    return sel;
  };

  /* Problemas → transformação */
  var pl = d.querySelector('.pains-list');
  if (pl) tabs(pl, function (b) { d.querySelectorAll('.pv').forEach(function (p) { p.hidden = p.id !== b.getAttribute('aria-controls'); }); });

  /* Processo: escolha manual da etapa */
  var P = [
    { t: 'Descoberta', d: 'Uma conversa para entender o negócio, quem vai usar e o que precisa ser resolvido. Saímos com o escopo definido.', e: 'Escopo do projeto', l: ['Objetivo', 'Páginas e telas', 'Funcionalidades'] },
    { t: 'Proposta', d: 'Investimento, prazo e condições por escrito, antes de qualquer trabalho começar.', e: 'Proposta comercial', l: ['Valor e forma de pagamento', 'Prazo por etapa', 'O que está e o que não está incluído'] },
    { t: 'Design', d: 'Você vê o desenho das telas no computador e no celular e aprova antes de qualquer linha de código.', e: 'Layout aprovado', l: ['Telas desktop', 'Telas mobile', 'Rodadas de ajuste'] },
    { t: 'Desenvolvimento', d: 'Construímos num ambiente de testes e você acompanha tudo por um link de prévia.', e: 'Link de prévia', l: ['Ambiente de testes', 'Painel funcionando', 'Testes no celular'] },
    { t: 'Publicação', d: 'O projeto vai para o seu domínio e continua com quem fez: suporte e pequenas alterações pelo WhatsApp.', e: 'Projeto no ar', l: ['Publicação no domínio', 'Orientação de uso', 'Suporte mensal'] }
  ];
  var pr = d.querySelector('[data-proc]');
  if (pr) {
    var q = function (k) { return pr.querySelector('[data-p="' + k + '"]'); }, bar = pr.querySelector('[data-proc-bar]');
    tabs(pr.querySelector('.proc-steps'), function (b, i) {
      var s = P[i]; q('t').textContent = s.t; q('d').textContent = s.d; q('e').textContent = s.e;
      q('l').innerHTML = s.l.map(function (x) { return '<li>' + x + '</li>'; }).join('');
      bar.style.width = ((i + 1) / P.length * 100) + '%';
    });
  }

  /* Entrada das seções: só com IntersectionObserver e sem movimento reduzido; nada fica escondido sem JS */
  if (!reduce && 'IntersectionObserver' in window) {
    var els = d.querySelectorAll('.sec .h2, .pains-grid, .real-vis, .demo-grid, .work-list, .plans, .studio-txt, .proc, .faq-list, .qform');
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    els.forEach(function (el) { if (el.getBoundingClientRect().top > window.innerHeight) { el.classList.add('rv'); io.observe(el); } });
  }

  /* Contatos vindos de /assets/js/config.js (mesma fonte do site atual) */
  var cfg = window.FEITIVA_SITE_CONFIG || {}, mail = (cfg.contact && cfg.contact.email) || '', wa = (cfg.contact && cfg.contact.whatsapp) || '5511915367166';
  var ml = d.querySelector('[data-mail]');
  if (ml && mail) { ml.href = 'mailto:' + mail; ml.textContent = mail; ml.hidden = false; }

  /* Formulário de orçamento */
  var f = d.querySelector('[data-qform]'); if (!f) return;
  var st = f.querySelector('[data-q-status]'), btn = f.querySelector('[data-q-submit]');
  var el = function (n) { return f.elements[n]; };
  var endpoint = cfg.form && /^https:\/\//.test(cfg.form.endpointUrl || '') ? cfg.form.endpointUrl : '';

  // máscara de telefone: (11) 91234-5678
  el('phone').addEventListener('input', function () {
    var v = this.value.replace(/\D/g, '').slice(0, 11), o = v;
    if (v.length > 2) o = '(' + v.slice(0, 2) + ') ' + v.slice(2);
    if (v.length > 7) o = '(' + v.slice(0, 2) + ') ' + v.slice(2, v.length - 4) + '-' + v.slice(-4);
    this.value = o;
  });

  var setErr = function (input, msgEl, msg) {
    var e = d.getElementById(msgEl); e.textContent = msg;
    [].concat(input).forEach(function (i) { if (msg) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid'); });
    return !msg;
  };
  var checkName = function () { return setErr(el('name'), 'q-name-e', el('name').value.trim().length >= 2 ? '' : 'Informe seu nome.'); };
  var checkContact = function () {
    var ph = el('phone').value.replace(/\D/g, ''), em = el('email').value.trim(), msg = '';
    if (!ph && !em) msg = 'Informe um WhatsApp ou um e-mail para respondermos.';
    else if (ph && (ph.length < 10 || ph.length > 11)) msg = 'O WhatsApp precisa ter DDD e número, como (11) 91234-5678.';
    else if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) msg = 'Confira o e-mail, como nome@empresa.com.br.';
    return setErr([el('phone'), el('email')], 'q-contact-e', msg);
  };
  el('name').addEventListener('blur', function () { if (this.value) checkName(); });
  ['phone', 'email'].forEach(function (n) {
    el(n).addEventListener('blur', function () { if (el('phone').value || el('email').value) checkContact(); });
    el(n).addEventListener('input', function () { if (this.getAttribute('aria-invalid')) checkContact(); });
  });

  var say = function (m, cls) { st.textContent = m; st.className = 'qstatus wide' + (cls ? ' ' + cls : ''); };
  f.addEventListener('submit', function (e) {
    e.preventDefault();
    var okN = checkName(), okC = checkContact();
    if (!okN || !okC) { (okN ? el('phone') : el('name')).focus(); say('Revise os campos destacados.', 'bad'); return; }
    if (el('website').value) { f.reset(); say('Recebemos sua solicitação.', 'ok'); return; } // honeypot
    var data = {}; ['name', 'company', 'phone', 'email', 'segment', 'projectType', 'budget', 'deadline', 'message'].forEach(function (n) { data[n] = el(n).value.trim(); });
    var key = JSON.stringify(data);
    if (sessionStorage.getItem('fq-last') === key) { say('Essa solicitação já foi enviada. Se quiser mudar algo, edite os campos.', 'bad'); return; }
    var p = new URLSearchParams(location.search);
    data.origin = { page: location.pathname, referrer: d.referrer || '', utm_source: p.get('utm_source') || '', utm_medium: p.get('utm_medium') || '', utm_campaign: p.get('utm_campaign') || '' };
    var done = function () { sessionStorage.setItem('fq-last', key); f.reset(); say('Recebemos sua solicitação. Vamos analisar as informações e entrar em contato pelo canal que você informou.', 'ok'); };

    if (endpoint) {
      btn.disabled = true; say('Enviando…');
      var hd = { 'Content-Type': 'application/json' }; if (cfg.form.apiKey) { hd.apikey = cfg.form.apiKey; hd.Prefer = 'return=minimal'; }
      fetch(endpoint, { method: 'POST', headers: hd, body: JSON.stringify(data) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); done(); })
        .catch(function () { say('Não foi possível enviar agora. Tente de novo ou chame no WhatsApp.', 'bad'); })
        .then(function () { btn.disabled = false; });
      return;
    }
    // Sem endpoint configurado: a mensagem segue pronta pelo WhatsApp (nada é simulado)
    var lines = ['Olá! Vim pelo site da Feitiva.', 'Nome: ' + data.name];
    [['company', 'Empresa'], ['phone', 'WhatsApp'], ['email', 'E-mail'], ['segment', 'Segmento'], ['projectType', 'Projeto'], ['budget', 'Investimento'], ['deadline', 'Prazo'], ['message', 'Detalhes']].forEach(function (x) { if (data[x[0]]) lines.push(x[1] + ': ' + data[x[0]]); });
    window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
    sessionStorage.setItem('fq-last', key);
    say('Abrimos o WhatsApp com a sua mensagem pronta. É só tocar em enviar.', 'ok');
  });
})();
