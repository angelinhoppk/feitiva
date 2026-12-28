#!/usr/bin/env python3
"""Gera as páginas do site institucional: python3 tools/site/build.py

Topo, rodapé, preços e contatos ficam só aqui. Edite este arquivo (ou os textos em
tools/site/privacidade.html) e rode de novo; não edite os HTML gerados.
As demonstrações em /portfolio/ e /demos/ não passam por aqui.
"""
import hashlib, html, json
from pathlib import Path
from urllib.parse import quote
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SITE = 'https://feitiva.com.br'
EMAIL = 'contact.feitiva@gmail.com'
WA, WA_SHOW = '5511915367166', '(11) 91536-7166'
LEADS = 'https://dwuhofdspdkkeygmceie.supabase.co'
# Chave pública: só permite gravar um pedido em ft_leads, não lê nada
LEADS_KEY = 'sb_publishable_LG8jOIdpg7FHpYybR_xxMw_dZfutV-U'

# Desconto por indicação: aparece nas dúvidas e no formulário
INDICADO = 'R$ 50'               # desconto na criação para quem foi indicado
QUEM_INDICOU = 'R$ 50, por Pix ou na mensalidade,'  # para o cliente que indicou, depois que o indicado paga

def ver(path):
    return f'/{path}?v=' + hashlib.sha256((ROOT / path).read_bytes()).hexdigest()[:8]

def wa(text='Olá! Vim pelo site da Feitiva.'):
    return f'https://wa.me/{WA}?text={quote(text)}'

WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.200-1.360A10 10 0 1 0 12 2Zm0 18.200a8.200 8.200 0 0 1-4.200-1.150l-.300-.180-3.080.810.820-3-.200-.310A8.200 8.200 0 1 1 12 20.200Zm4.500-6.140c-.250-.120-1.460-.720-1.680-.800-.230-.080-.390-.120-.560.120-.160.250-.640.800-.780.970-.140.160-.290.180-.530.060a6.700 6.700 0 0 1-3.350-2.930c-.250-.440.250-.410.720-1.350.080-.160.040-.300-.020-.420l-.760-1.830c-.200-.480-.400-.410-.560-.420h-.470a.900.900 0 0 0-.660.310 2.770 2.770 0 0 0-.860 2.060c0 1.210.880 2.390 1.010 2.550.120.160 1.740 2.660 4.220 3.730 1.570.680 2.180.740 2.970.620.480-.070 1.460-.600 1.670-1.170.200-.580.200-1.070.140-1.180-.060-.100-.220-.160-.470-.290Z"/></svg>'

def wa_btn(label='Falar no WhatsApp', cls='btn-1', text=None):
    return f'<a class="btn {cls}" href="{wa(text) if text else wa()}">{WA_ICON}{label}</a>'

def img(name, alt, sizes, eager=False):
    files = sorted((ROOT / 'assets/img/telas').glob(f'{name}-[0-9]*.webp'), key=lambda p: int(p.stem.rsplit('-', 1)[1]))
    if not files: raise SystemExit(f'imagem não encontrada: {name}')
    w, h = Image.open(files[-1]).size
    rel = lambda p: '/' + str(p.relative_to(ROOT))
    srcset = ', '.join(f'{rel(p)} {p.stem.rsplit("-", 1)[1]}w' for p in files)
    load = 'fetchpriority="high"' if eager else 'loading="lazy" decoding="async"'
    return f'<img src="{rel(files[-1])}" srcset="{srcset}" sizes="{sizes}" width="{w}" height="{h}" alt="{html.escape(alt)}" {load}>'

def clip(name, alt):
    return f'<div class="clip"><video data-src="/assets/clipes/{name}.mp4" poster="/assets/clipes/{name}.webp" muted loop playsinline preload="none" aria-label="{html.escape(alt)}"></video></div>'

PAUSE = '<button class="mini" type="button" data-pausa hidden><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 1h3v12H2zM9 1h3v12H9z"/></svg><span>Pausar movimento</span></button>'

HALF = '(max-width:820px) calc(100vw - 40px), 680px'
FULL = '(max-width:820px) calc(100vw - 40px), 1180px'
CELL = '(max-width:820px) 60vw, 272px'

def page(path, title, desc, body, *, index=True, ld=None, og='/assets/img/compartilhar.jpg'):
    url = SITE + path
    here = lambda p: ' aria-current="page"' if path == p else ''
    home = '' if path == '/' else '/'
    links = f'<a href="/projetos/"{here("/projetos/")}>Projetos</a><a href="{home}#precos">Preços</a><a href="{home}#faq">Dúvidas</a>'
    head_index = f'<link rel="canonical" href="{url}">' if index else '<meta name="robots" content="noindex">'
    ld_tag = f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>\n' if ld else ''
    body_tag = '<body class="home" data-site="kori">' if path == '/' else '<body>'
    doc = f'''<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; connect-src 'self' {LEADS}; object-src 'none'; base-uri 'none'; form-action 'self'">
<title>{title}</title>
<meta name="description" content="{desc}">
{head_index}
<meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="Feitiva">
<meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}{og}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#10131a">
<link rel="icon" type="image/svg+xml" href="/assets/img/favicon.svg">
<link rel="preload" href="/assets/fonts/schibsted-grotesk-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{ver('assets/feitiva.css')}">
{ld_tag}</head>
{body_tag}
<!-- Página gerada por tools/site/build.py -->
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<header class="top"><div class="wrap">
  <a class="logo" href="/" aria-label="Feitiva, página inicial">Feitiva<i aria-hidden="true">.</i></a>
  <nav class="nav" aria-label="Principal">{links}</nav>
  <a class="btn btn-1" href="{wa()}">{WA_ICON}<span class="long">Falar no WhatsApp</span><span class="short">WhatsApp</span></a>
  <details class="menu"><summary>Menu</summary><nav aria-label="Menu">{links}<a href="{home}#contato">Contato</a></nav></details>
</div></header>
<main id="conteudo">
{body.strip()}
</main>
<footer class="foot"><div class="wrap">
  <div><a class="logo" href="/" aria-label="Feitiva, página inicial">Feitiva<i aria-hidden="true">.</i></a><p>Criação de sites para empresas.<br>Grande São Paulo, atendimento em todo o Brasil.</p></div>
  <div><a href="/projetos/">Projetos</a><br><a href="{home}#precos">Preços</a><br><a href="{home}#faq">Dúvidas</a></div>
  <div><a href="{wa()}">WhatsApp {WA_SHOW}</a><br><a href="mailto:{EMAIL}">Enviar e-mail</a><br><a href="https://instagram.com/feitiva.br">Instagram</a></div>
  <p class="fine">© 2026 Feitiva. Este site não usa cookies. <a href="/privacidade/">Privacidade</a></p>
</div></footer>
<script src="{ver('assets/feitiva.js')}" defer></script>
</body>
</html>
'''
    out = ROOT / (path.strip('/') + '/index.html' if path.endswith('/') and path != '/' else 'index.html' if path == '/' else path.strip('/'))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(doc, encoding='utf-8')
    return url

# ---------------------------------------------------------------- página inicial

# desenho do que vem em cada plano: 1 página, 5 páginas, página com agenda no celular
PAGS = {'Página única': '<i></i>', 'Site completo': '<i></i>' * 5, 'Site com agenda': '<i></i><b></b>'}

def price(name, value, month, desc, items, main=False):
    lis = ''.join(f'<li>{i}</li>' for i in items)
    return f'''<article class="price papel{' main' if main else ''}">
  <div class="pags n{len(PAGS[name]) // 7}" aria-hidden="true">{PAGS[name]}</div>
  <h3>{name}</h3>
  <p class="v">R$ {value}</p><p class="m">mais R$ {month} por mês</p>
  <p class="d">{desc}</p>
  <ul class="list">{lis}</ul>
  {wa_btn('Quero este', 'btn-1' if main else 'btn-2', f'Olá! Vim pelo site da Feitiva e quero saber mais sobre o plano {name} (R$ {value}).')}
</article>'''

def work(clip_name, title, text, links, alt, tag='h3'):
    a = ''.join(f'<a href="{u}">{t}</a>' for t, u in links)
    media = clip(clip_name, alt) if (ROOT / f'assets/clipes/{clip_name}.mp4').exists() else f'<div class="shot">{img(clip_name, alt, HALF)}</div>'
    return f'<article class="work">{media}<{tag}>{title}</{tag}><p>{text}</p><div class="links">{a}</div></article>'

# horários da demonstração da abertura; quem tem nome já está ocupado
DAY = [('09:00', ''), ('10:30', 'Paulo Reis'), ('14:00', ''), ('15:00', ''), ('16:30', 'Caio Lemos'), ('18:00', '')]

# quem faz o quê em cada etapa: responde por que não fazer o site sozinho
ETAPAS = [
    ('Conversa', 'Conta o que a empresa faz.', 'Pergunta o que o site precisa resolver e diz o que dá para fazer.'),
    ('Proposta', 'Lê e decide.', 'Escreve o preço, o prazo e o que está incluído.'),
    ('Criação', 'Envia textos e fotos e aprova o desenho.', 'Desenha, programa e mostra tudo num link de prévia.'),
    ('No ar', 'Usa o site e avisa quando algo mudar.', 'Cuida de domínio, hospedagem e suporte todo mês.'),
]

FAQ = [
    ('Não é melhor eu mesmo montar num construtor de sites?', 'Pode ser, se você tem tempo, gosta de mexer e uma página simples resolve. A Feitiva faz mais sentido se você não quer montar nem cuidar do site, se quer um desenho feito para a sua empresa ou se precisa de agenda, pedidos ou painel.'),
    ('Quanto tempo leva?', 'A página única fica pronta em 7 a 14 dias depois que você envia textos e fotos. Site completo, agenda e sistemas têm prazo escrito na proposta, antes de começar.'),
    ('O que a mensalidade cobre?', 'Hospedagem, domínio, suporte e pequenas alterações dentro das horas do plano. Mudanças maiores são orçadas à parte, sempre antes de fazer.'),
    ('Tem desconto por indicação?', f'Tem. Se um cliente da Feitiva indicou você, a criação sai {INDICADO} mais barata. Diga o nome de quem indicou no primeiro contato, pelo WhatsApp ou pelo formulário. Quem indicou ganha {QUEM_INDICOU} depois que você pagar a criação. Vale uma indicação por site e não soma com comissão de parceiro.'),
    ('Preciso entender de tecnologia?', 'Não. Você aprova o desenho das telas, acompanha por um link de prévia e recebe orientação para usar o painel.'),
    ('Quem escreve os textos e tira as fotos?', 'Você envia, e nós ajudamos a organizar. Se precisar de redação completa ou de sessão de fotos, isso é combinado à parte.'),
    ('Vocês fazem site para o meu ramo?', 'Provavelmente sim. Já criamos site para consultório de neuropsicologia e demonstrações para restaurante, clínica, salão, barbearia, café e confeitaria. Conte o que você faz e dizemos se faz sentido.'),
    ('Quantas alterações posso pedir?', 'São 2 rodadas de ajuste na Página única e no Site completo, e 3 no Site com agenda. Depois de publicado, pequenas alterações entram no suporte mensal.'),
    ('Os dados dos meus clientes ficam protegidos?', 'Nos sites com painel, o acesso é por login e o banco de dados tem regras para cada empresa ver só os próprios dados. As demonstrações deste site usam apenas pessoas fictícias.'),
]

# vitrine da abertura: chave dos vídeos, ramo, frase do título, nome, o que é, endereço
VITRINE = [
    ('kori', 'Café', 'do seu café', 'Kōri', 'Marca fictícia, criada por nós', '/demos/kori/'),
    ('lidiane', 'Consultório', 'do seu consultório', 'Lidiane Machado', 'Cliente, em Cotia (SP)', 'https://lidianemachadoneuropsi.com.br/'),
    ('brasa', 'Hamburgueria', 'da sua hamburgueria', 'Brasa Negra', 'Marca fictícia, criada por nós', '/portfolio/brasa-negra/'),
    ('unhas', 'Salão', 'do seu salão', 'Rosé Nail Studio', 'Marca fictícia, criada por nós', '/portfolio/unhas/'),
    ('barbearia', 'Barbearia', 'da sua barbearia', 'Navalha', 'Marca fictícia, criada por nós', '/portfolio/barbearia/'),
    ('clara', 'Clínica', 'da sua clínica', 'Clara Odontologia', 'Marca fictícia, criada por nós', 'https://clara.feitiva.com.br/'),
    ('fita', 'Confeitaria', 'da sua confeitaria', 'Fita Azul', 'Marca fictícia, criada por nós', 'https://fita-azul.feitiva.com.br/'),
]

# no celular o ramo fica numa linha só dele, para a página não pular a cada troca
quebra = lambda f: '&#10;'.join(f.rsplit(' ', 1))

def video(name, cel=False):
    f = f'/assets/clipes/{name}{"-cel" if cel else ""}'
    return f'<video data-src="{f}.mp4" poster="{f}.webp" muted loop playsinline preload="none"></video>'

def obra(name, title, text, url, cel=False):
    return f'<article class="obra{" fina" if cel else ""}" data-rv><a href="{url}"><div class="painel p-{name}" aria-hidden="true"><div class="{"cel" if cel else "tela"}">{video(name, cel)}</div></div><h3>{title}</h3><p>{text}</p></a></article>'

def home():
    faq = ''.join(f'<details><summary>{q}</summary><p>{a}</p></details>' for q, a in FAQ)
    slots = ''.join(f'<button type="button" data-h="{h}" aria-pressed="false"{" disabled" if who else ""}>{h}</button>' for h, who in DAY)
    rows = ''.join(f'<li data-h="{h}"><time>{h}</time>' + (f'<div class="ev">{who}<span>Confirmado</span></div>' if who else '<div><span class="livre">Livre</span></div>') + '</li>' for h, who in DAY)
    ramos = ''.join(f'<button type="button" data-ramo="{k}" data-frase="{quebra(fr)}" data-nome="{n}" data-tipo="{t}" data-url="{u}" aria-pressed="{"true" if i == 0 else "false"}">{r}</button>' for i, (k, r, fr, n, t, u) in enumerate(VITRINE))
    passos = ''.join(f'<li><h3><button type="button" data-passo aria-expanded="true">{t}</button></h3><div class="passo-c"><dl><div><dt>Você</dt><dd>{v}</dd></div><div><dt>Feitiva</dt><dd>{f}</dd></div></dl></div></li>' for t, v, f in ETAPAS)
    k, _, _, nome, tipo, url = VITRINE[0]
    first = lambda cel: f'<video poster="/assets/clipes/{k}{"-cel" if cel else ""}.webp" muted loop playsinline preload="none"></video>'
    body = f'''
<section class="hero">
  <div class="wrap">
    <div class="hero-t">
      <h1><span class="sr">Criamos o site da sua empresa</span><span aria-hidden="true"><span class="l">Criamos o site</span><span class="troca"><b>{quebra('da sua empresa')}</b></span></span></h1>
      <div><p class="lead">A Feitiva desenha, programa e cuida de sites para pequenas empresas. A criação começa em R$ 397, mais R$ 49 por mês.</p>
        <div class="acts">{wa_btn()}<a class="btn btn-2" href="#precos">Ver preços</a></div></div>
    </div>
    <div class="ramos" role="group" aria-label="Veja um site por ramo">{ramos}<a href="{wa('Olá! Vim pelo site da Feitiva. Vocês fazem site para o meu ramo? Eu trabalho com ')}">Outro ramo?</a></div>
    <div class="vit" data-vitrine aria-hidden="true"><div class="tela" data-quadro="">{first(False)}</div><div class="cel" data-quadro="-cel">{first(True)}</div></div>
    <div class="legenda"><span><strong>{nome}</strong>. <span>{tipo}</span></span><a data-abrir href="{url}">Abrir este site</a>{PAUSE}</div>
  </div>
</section>

<section class="sec cliente">
  <div class="wrap">
    <div class="retrato">{img('lidiane-foto', 'Lidiane Machado sentada numa poltrona, sorrindo', '(max-width:860px) 92vw, 560px')}</div>
    <div data-rv><h2>O site e o painel da Lidiane</h2>
      <p class="lead h2-sub">Lidiane Machado é psicóloga e neuropsicóloga em Cotia (SP). O paciente pede horário pelo site, e ela organiza a agenda e os relatórios no painel.</p>
      <ul class="list h2-sub"><li>Site próprio, no domínio dela</li><li>Pedido de horário sem precisar ligar</li><li>Painel com agenda e relatórios por paciente</li></ul>
      <div class="acts"><a class="btn btn-1" href="https://lidianemachadoneuropsi.com.br/">Visitar o site</a><a class="btn btn-2" href="/projetos/consultorio-neuropsicologia/">Ver como foi feito</a></div></div>
  </div>
</section>

<section class="sec soft" id="projetos"><span class="anchor" id="demonstracoes"></span>
  <div class="wrap">
    <div class="head"><div><h2>Cada empresa com a sua cara</h2><p class="lead h2-sub">Criamos estas marcas para mostrar o que sabemos fazer. Os sites abrem e funcionam.</p></div><a class="btn btn-2" href="/projetos/">Ver todos os projetos</a></div>
    <div class="obras">
      {obra('brasa', 'Brasa Negra', 'Hamburgueria. O lanche se monta enquanto a página rola.', '/portfolio/brasa-negra/')}
      {obra('unhas', 'Rosé Nail Studio', 'Salão de unhas, com serviços, preços e pedido de horário.', '/portfolio/unhas/', True)}
      {obra('barbearia', 'Navalha', 'Barbearia, com horário por serviço e barbeiro.', '/portfolio/barbearia/', True)}
      {obra('clara', 'Clara Odontologia', 'Clínica, com agendamento e painel do dentista.', 'https://clara.feitiva.com.br/')}
      {obra('bocao', 'Bocão Burger', 'Lanchonete com mascote, cardápio e sacola de pedidos.', '/portfolio/bocao/')}
      {obra('fita', 'Fita Azul', 'Confeitaria. A pessoa escolhe o doce apontando na vitrine.', 'https://fita-azul.feitiva.com.br/', True)}
    </div>
  </div>
</section>

<section class="sec dark recursos" id="solucoes">
  <div class="wrap">
    <div><h2>Seu site também pode atender</h2>
      <p class="lead h2-sub">Além de apresentar a empresa, ele recebe pedidos enquanto você trabalha. Toque num horário e veja o pedido chegar na agenda.</p>
      <ul class="list"><li><strong>Agenda online</strong><span>O cliente escolhe um horário livre e você confirma.</span></li><li><strong>Cardápio com sacola</strong><span>O pedido chega montado no WhatsApp.</span></li><li><strong>Painel</strong><span>Você acompanha pedidos e horários no celular ou no computador.</span></li></ul></div>
    <div class="stage" data-stage data-fase="escolha" role="group" aria-label="Demonstração: pedido de horário no celular e agenda da empresa">
      <div class="stage-in">
        <div class="cel papel">
          <div class="cel-top"><strong>Navalha</strong><small>Barbearia (exemplo)</small></div>
          <div class="passo t-pedir"><p class="dia-t" data-dia>Quinta-feira</p><div class="slots">{slots}</div><button class="btn btn-1" type="button" data-pedir>Pedir horário</button></div>
          <div class="passo t-fim"><div class="selo"><svg viewBox="0 0 48 48" aria-hidden="true"><path class="ok" d="M12 25l9 9 16-19"/><path class="rel" d="M24 12v13l8 5"/></svg></div><strong data-tit>Pedido enviado</strong><p data-sub></p><button class="btn btn-2" type="button" data-denovo>Marcar outro</button></div>
        </div>
        <div class="age papel">
          <header><div><strong>Agenda</strong><small data-dia>Quinta-feira</small></div><div class="pend"><b data-cont>0</b> a confirmar</div></header>
          <ul class="linhas">{rows}</ul>
        </div>
      </div>
      <p class="note"><span data-dica>Pessoas e horários são fictícios.</span> <a href="/portfolio/barbearia/painel/">Abrir o painel da barbearia</a></p>
    </div>
  </div>
</section>

<section class="sec soft" id="precos">
  <div class="wrap">
    <h2>Quanto custa</h2>
    <p class="lead h2-sub">Você paga a criação uma vez e uma mensalidade que cobre hospedagem, domínio e suporte. Todos os planos funcionam no celular.</p>
    <div class="prices" data-rvs>
      {price('Página única', '397', '49', 'Uma página com seus serviços e o botão do WhatsApp.', ['1 página', '2 rodadas de ajuste'])}
      {price('Site completo', '697', '79', 'Para apresentar serviços, equipe e fotos em páginas próprias.', ['Até 5 páginas', '2 rodadas de ajuste'])}
      {price('Site com agenda', '997', '109', 'O site recebe os pedidos, e você confirma num painel simples.', ['Pedido de horário ou de produto', 'Painel para confirmar', '3 rodadas de ajuste'], True)}
    </div>
    <div class="custom papel" data-rv><div><h3>Sistema sob medida</h3><p>Relatórios, controle financeiro, mais de um profissional ou outra rotina da sua empresa. O valor depende das telas necessárias.</p></div>{wa_btn('Pedir uma proposta', 'btn-2', 'Olá! Vim pelo site da Feitiva e quero uma proposta de sistema sob medida.')}</div>
    <p class="note terms">São valores de partida. Alguns exemplos acima têm recursos de sistema sob medida, como relatórios e financeiro. Horas de suporte além do plano são combinadas antes.</p>
  </div>
</section>

<section class="sec feito" id="estudio" data-feito>
  <div class="feito-in"><div class="wrap">
    <div class="feito-t"><h2>Você cuida da empresa, nós cuidamos do site</h2>
      <p class="lead h2-sub">Você fala direto com quem desenha, programa e dá suporte. A Feitiva fica na Grande São Paulo e atende em todo o Brasil.</p></div>
    <div class="mesa" data-etapa="4" aria-hidden="true">
      <div class="m-chat"><p>Oi! Tenho um café e preciso de um site.</p><p>Oi! O que ele precisa fazer?</p><p>Mostrar o cardápio e receber pedidos.</p></div>
      <div class="m-prop"><strong>Proposta</strong><small>Exemplo para um café</small><ul><li>O que entra<b>Site e pedidos</b></li><li>Criação<b>R$ 997</b></li><li>Por mês<b>R$ 109</b></li><li>Prazo<b>Escrito aqui</b></li></ul><i>De acordo</i></div>
      <div class="m-nav"><div class="m-url"><span>Prévia para aprovar</span><span>www.suaempresa.com.br</span></div>
        <div class="m-pag"><div class="m-fio"><i></i><i></i><i></i><i></i><i></i><i></i></div><div class="m-cor"><video data-src="/assets/clipes/kori.mp4" data-segura poster="/assets/clipes/kori.webp" muted loop playsinline preload="none"></video></div></div></div>
      <div class="cel m-cel"><video data-src="/assets/clipes/kori-cel.mp4" data-segura poster="/assets/clipes/kori-cel.webp" muted loop playsinline preload="none"></video></div>
    </div>
    <ol class="passos" id="processo">{passos}</ol>
    <div class="feito-p">{PAUSE}</div>
  </div></div>
</section>

<section class="sec" id="faq">
  <div class="wrap two"><div><h2>Dúvidas comuns</h2><p class="h2-sub">Ficou outra? Pergunte direto.</p><p class="h2-sub">{wa_btn('Perguntar no WhatsApp', 'btn-2', 'Olá! Vim pelo site da Feitiva e tenho uma dúvida: ')}</p></div><div class="faq">{faq}</div></div>
</section>

<section class="sec dark" id="contato"><span class="anchor" id="orcamento"></span>
  <div class="wrap two">
    <div><h2>Vamos fazer o seu?</h2>
      <p class="lead h2-sub">Conte o que a sua empresa faz. O WhatsApp é o caminho mais rápido. Se preferir, deixe o contato no formulário e nós chamamos você.</p>
      <p class="h2-sub">{wa_btn(f'WhatsApp {WA_SHOW}')}</p></div>
    <div>
      <form class="form papel" data-form data-url="{LEADS}/rest/v1/ft_leads" data-key="{LEADS_KEY}" data-wa="{WA}" novalidate hidden>
        <div class="full"><label for="f-name">Nome</label><input id="f-name" name="name" autocomplete="name" maxlength="120" required aria-describedby="e-name"><p class="err" id="e-name"></p></div>
        <div><label for="f-phone">WhatsApp com DDD</label><input id="f-phone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" aria-describedby="e-phone"><p class="err" id="e-phone"></p></div>
        <div><label for="f-email">E-mail <span>(opcional)</span></label><input id="f-email" name="email" type="email" autocomplete="email" maxlength="160" aria-describedby="e-email"><p class="err" id="e-email"></p></div>
        <div class="full"><label for="f-message">O que você precisa <span>(opcional)</span></label><textarea id="f-message" name="message" maxlength="2000" rows="4"></textarea></div>
        <div class="full"><label for="f-referral">Quem te indicou? <span>(opcional)</span></label><input id="f-referral" name="referral" autocomplete="off" maxlength="120" aria-describedby="h-referral"><p class="hint" id="h-referral">Se foi um cliente nosso, a criação sai {INDICADO} mais barata.</p></div>
        <div class="hp" aria-hidden="true"><label for="f-website">Deixe em branco</label><input id="f-website" name="website" tabindex="-1" autocomplete="off"></div>
        <div class="full"><button class="btn btn-1" type="submit">Enviar pedido</button></div>
        <p class="full status" role="status"></p>
        <p class="full note">Usamos seus dados só para responder a este pedido. Fora o nome de quem indicou você, não envie dados de outras pessoas. <a href="/privacidade/">Política de privacidade</a></p>
      </form>
      <div class="done papel" tabindex="-1" hidden><h3>Pedido enviado</h3><p>Seu contato ficou registrado. Para agilizar a resposta, avise também pelo WhatsApp: a mensagem já vai escrita.</p>{wa_btn('Avisar no WhatsApp').replace('<a ', '<a data-wa ', 1)}</div>
      <noscript><p>Para usar o formulário, ative o JavaScript no navegador ou chame no WhatsApp.</p></noscript>
    </div>
  </div>
</section>
'''
    ld = {'@context': 'https://schema.org', '@type': 'ProfessionalService', 'name': 'Feitiva', 'url': SITE + '/',
          'description': 'Criação de sites para pequenas empresas, com agenda online, cardápio e painel quando precisa.', 'email': EMAIL,
          'telephone': '+55 11 91536-7166', 'areaServed': 'BR', 'priceRange': 'A partir de R$ 397',
          'image': SITE + '/assets/img/compartilhar.jpg', 'sameAs': ['https://instagram.com/feitiva.br']}
    return page('/', 'Criação de sites para empresas | Feitiva', 'A Feitiva cria sites para pequenas empresas, com agenda online, cardápio e painel quando precisa. Veja projetos em funcionamento e preços: a partir de R$ 397, mais R$ 49 por mês.', body, ld=ld)

# ---------------------------------------------------------------- projetos

def cta():
    return f'<section class="sec cta"><div class="wrap head"><div><h2>Quer algo parecido?</h2><p class="h2-sub">Conte o que você faz e receba uma proposta com preço e prazo por escrito.</p></div>{wa_btn()}</div></section>'

def case(slug, title, kind, desc, lead, acts, cover, problem, blocks, feats, nxt, phone=None):
    btns = ''.join(f'<a class="btn {"btn-1" if i == 0 else "btn-2"}" href="{u}">{t}</a>' for i, (t, u) in enumerate(acts))
    li = ''.join(f'<li><strong>{a}</strong><br>{b}</li>' for a, b in feats)
    rows = ''
    for h, t, im, alt, is_phone in blocks:
        pic = f'<div class="phone-in">{img(im, alt, CELL)}</div>' if is_phone else f'<div class="shot">{img(im, alt, HALF)}</div>'
        text = f'<div><h2>{h}</h2><p>{t}</p></div>'
        rows += f'<div class="duo{"" if is_phone else " wide"}">{text if is_phone else pic}{pic if is_phone else text}</div>'
    body = f'''
<section class="page capa"><div class="wrap">
  <p class="crumb"><a href="/projetos/">Todos os projetos</a></p>
  <h1>{title}</h1><p class="kind">{kind}</p>
  <p class="lead">{lead}</p>
  <div class="acts">{btns}</div>
  <div class="cover">{img(cover[0], cover[1], FULL, True)}</div>
</div></section>
<section class="sec page"><div class="wrap two"><h2>O problema</h2><p class="lead">{problem}</p></div></section>
{'<section class="sec soft page"><div class="wrap flow">' + rows + '</div></section>' if rows else ''}
<section class="sec page"><div class="wrap two"><h2>O que foi feito</h2><div><ul class="list">{li}</ul><p class="h2-sub">Próximo projeto: <a href="{nxt[1]}">{nxt[0]}</a></p></div></div></section>
{cta()}'''
    return page(f'/projetos/{slug}/', f'{title} | Projetos Feitiva', desc, body)

FICT = 'Marca fictícia, criada pela Feitiva para demonstração'

def cases():
    urls = []
    urls.append(case('consultorio-neuropsicologia', 'Consultório de neuropsicologia', 'Projeto de cliente: Lidiane Machado, Cotia (SP)',
        'Site e painel do consultório de Lidiane Machado: pedido de horário pelo site, agenda com vários períodos por dia e relatórios por paciente.',
        'Um site público para apresentar o trabalho e receber pedidos de horário, ligado a um painel privado com agenda e relatórios.',
        [('Testar o painel', 'https://demo-psi.feitiva.com.br/'), ('Visitar o site no ar', 'https://lidianemachadoneuropsi.com.br/')],
        ('lidiane-site', 'Página inicial do site de Lidiane Machado, com a foto dela e o botão de agendar'),
        'Era preciso apresentar o consultório, receber pedidos de horário e organizar agenda e relatórios num lugar só, com acesso restrito.',
        [('O paciente pede o horário pelo celular', 'O site apresenta a profissional e a avaliação neuropsicológica, e o pedido de horário é feito ali mesmo.', 'consultorio-pedido', 'Pedido de horário no celular', True),
         ('A semana fica numa agenda só', 'O painel aceita vários períodos no mesmo dia. Os pedidos do site chegam como pendentes até a confirmação.', 'consultorio-agenda', 'Agenda da semana no painel', False)],
        [('Agenda flexível', 'Mais de um período de atendimento por dia.'), ('Pedidos do site', 'Chegam como pendentes e são confirmados no painel.'),
         ('Relatórios de sessão', 'Separados por paciente, com histórico de versões.'), ('Acesso restrito', 'Login e regras de acesso em todas as tabelas do banco de dados.'),
         ('Privacidade', 'O sistema real guarda dados de pacientes e não é exibido. As telas do painel e do pedido de horário nesta página são da demonstração, com pessoas fictícias.')],
        ('Feitiva Clinic', '/projetos/feitiva-clinic/')))
    urls.append(case('feitiva-clinic', 'Feitiva Clinic', 'Produto da Feitiva, em desenvolvimento',
        'Plataforma para clínicas: o paciente pede um dia pelo site e a clínica confirma horário e profissional no painel.',
        'Uma plataforma para clínicas com mais de um profissional. O paciente pede um dia pelo site e a equipe confirma no painel.',
        [('Abrir a demonstração', 'https://feitiva-clinic.vercel.app')], ('clinic', 'Página inicial da Clínica Aurora, clínica fictícia da demonstração'),
        'Muitas clínicas recebem pedidos por telefone, WhatsApp e Instagram ao mesmo tempo. Quem confirma perde tempo procurando.',
        [('O paciente conhece a clínica e pede um dia', 'Especialidades, equipe e contato com a identidade de cada clínica. O pedido é conferido antes de ser enviado.', 'clinic-celular', 'Site da clínica no celular', True),
         ('A equipe confirma no painel', 'Cada clínica entra com login e vê apenas os próprios pedidos.', 'clinic-painel', 'Painel com as solicitações de agendamento', False)],
        [('Agendamento online', 'O paciente escolhe a especialidade e o dia.'), ('Gestão de pedidos', 'A situação de cada solicitação num lugar só.'),
         ('Equipe e especialidades', 'Cadastro feito pela própria clínica.'), ('Dados separados', 'Acesso por login e por clínica.')],
        ('Clara Odontologia', 'https://clara.feitiva.com.br/')))
    urls.append(case('na-chapa-burger', 'Na Chapa Burger', FICT,
        'Cardápio próprio com carrinho e painel da loja: o pedido chega no painel e no WhatsApp, com preços, horário e taxas controlados pela loja.',
        'Um cardápio próprio com carrinho. O pedido chega no painel da loja e no WhatsApp.',
        [('Abrir o cardápio', '/portfolio/hamburgueria/'), ('Abrir o painel da loja', '/portfolio/hamburgueria/painel/')], ('burger', 'Página inicial da Na Chapa Burger'),
        'Aplicativos de entrega cobram uma parte de cada pedido. Um cardápio próprio leva o cliente direto para a loja.',
        [('O cliente monta o pedido', 'Carrinho, taxa de entrega por bairro e aviso de aberto ou fechado conforme o horário.', 'hamburgueria-celular', 'Cardápio no celular', True),
         ('A equipe acompanha cada etapa', 'O pedido passa por novo, na chapa, saiu e entregue. A loja também muda cardápio, horário e taxas.', 'burger-painel', 'Painel de pedidos separado por etapa', False)],
        [('Carrinho', 'Itens, quantidades e observações.'), ('Taxa por bairro', 'Calculada antes de enviar.'), ('Aberto ou fechado', 'Segue o horário da loja.'), ('Relatório do dia', 'Total vendido, ticket médio e item mais pedido.')],
        ('Rosé Nail Studio', '/projetos/rose-nail-studio/')))
    urls.append(case('rose-nail-studio', 'Rosé Nail Studio', FICT,
        'Site para estúdio de unhas com preços, galeria e pedido de agendamento por serviço, dia e período.',
        'Serviços com preço, galeria e um pedido de horário que chega pronto no WhatsApp do estúdio.',
        [('Abrir a demonstração', '/portfolio/unhas/')], ('unhas', 'Página inicial do Rosé Nail Studio'),
        'Responder um por um quanto custa e se tem horário toma o dia de quem atende. O site responde antes da conversa.',
        [('A cliente escolhe serviço, dia e período', 'A galeria mostra o trabalho, os preços estão à vista e o pedido segue completo para o WhatsApp.', 'unhas-celular', 'Site do estúdio no celular', True)],
        [('Serviços com preço', 'Sem precisar perguntar.'), ('Galeria', 'Trabalhos do estúdio em destaque.'), ('Agendamento', 'Serviço, dia e período.'), ('Pedido no WhatsApp', 'Chega pronto para confirmar.')],
        ('Kōri', '/projetos/kori/')))
    urls.append(case('kori', 'Kōri', FICT,
        'Site de um bar de bebidas geladas fictício, com bebidas em movimento, 17 receitas e sacola de pedidos simulada.',
        'Um bar de bebidas geladas em que a bebida aparece em movimento e a escolha vai até a retirada.',
        [('Abrir a demonstração', '/demos/kori/')], ('kori', 'Página inicial da Kōri com um latte gelado'),
        'Uma foto parada não mostra o que há de especial numa bebida. A página usa movimento para apresentar cada uma e leva a pessoa até a sacola.', [],
        [('Quatro bebidas em movimento', 'As cenas foram geradas por IA e animadas no Google Flow. É possível pausar, voltar ou arrastar sobre o copo.'),
         ('Cardápio', '17 receitas e três pontos fictícios de retirada em São Paulo.'), ('Sacola', 'Fica no navegador. A simulação termina sem cadastro, envio de pedido ou cobrança.')],
        ('Maison Rosé', '/projetos/maison-rose/')))
    urls.append(case('maison-rose', 'Maison Rosé', FICT,
        'Site de confeitaria com cardápio de bolos e encomenda que chega pronta no WhatsApp.',
        'Cardápio de bolos com preço e uma encomenda guiada, que chega pronta no WhatsApp.',
        [('Abrir a demonstração', 'https://maison-rose.feitiva.com.br/')], ('maison-rose', 'Página inicial da Maison Rosé com um bolo de framboesa'),
        'Encomenda de bolo costuma virar uma conversa longa: sabor, tamanho, data, retirada. O site resolve isso antes do WhatsApp.',
        [('O cliente escolhe e encomenda', 'Os bolos aparecem com preço, e o formulário reúne sabor, tamanho e data.', 'maison-rose-celular', 'Site da confeitaria no celular', True)],
        [('Cardápio com preços', 'Bolos organizados e fáceis de comparar.'), ('Bolo assinatura', 'As camadas mostradas por dentro.'), ('Encomenda guiada', 'Sabor, tamanho e data num formulário.'), ('Pedido no WhatsApp', 'A mensagem já sai completa.')],
        ('Consultório de neuropsicologia', '/projetos/consultorio-neuropsicologia/')))
    return urls

def projects():
    P = '/projetos/'
    site, see = 'Abrir a demonstração', 'Ver o projeto'
    body = f'''
<section class="page capa"><div class="wrap">
  <h1>Projetos</h1>
  <p class="lead">Primeiro o trabalho feito para cliente. Os demais usam marcas fictícias, criadas por nós para você abrir e testar.</p>
  <div class="cover">{img('lidiane-site', 'Página inicial do site de Lidiane Machado', FULL, True)}</div>
</div></section>
<section class="sec page"><div class="wrap two"><h2>Consultório de Lidiane Machado</h2>
  <div><p class="lead">Projeto de cliente, em Cotia (SP). Site público com pedido de horário e painel privado com agenda e relatórios por paciente.</p>
  <div class="acts"><a class="btn btn-1" href="{P}consultorio-neuropsicologia/">Ver o projeto</a><a class="btn btn-2" href="https://demo-psi.feitiva.com.br/">Testar o painel</a></div></div></div></section>
<section class="sec soft page"><div class="wrap">
  <div class="head"><h2>Marcas fictícias para testar</h2>{PAUSE}</div>
  <div class="works h2-sub">
    {work('brasa', 'Brasa Negra', 'O lanche se monta conforme a página rola.', [(site, '/portfolio/brasa-negra/')], 'O hambúrguer da Brasa Negra sendo montado')}
    {work('clara', 'Clara Odontologia', 'Agendamento e painel do dentista com odontograma e financeiro.', [(site, 'https://clara.feitiva.com.br/')], 'O site da Clara Odontologia rolando')}
    {work('unhas', 'Rosé Nail Studio', 'Serviços com preço, galeria e pedido de horário.', [(see, P + 'rose-nail-studio/')], 'O site do Rosé Nail Studio rolando')}
    {work('kori', 'Kōri', 'Bebidas em movimento e sacola de pedidos.', [(see, P + 'kori/')], 'Café se misturando ao leite num copo da Kōri')}
    {work('fita', 'Fita Azul', 'Confeitaria em que a pessoa aponta o doce na vitrine e monta a caixa.', [(site, 'https://fita-azul.feitiva.com.br/')], 'A vitrine de doces da Fita Azul')}
    {work('barbearia', 'Barbearia Navalha', 'Agendamento por serviço e barbeiro, com agenda do dia no painel.', [('Site do cliente', '/portfolio/barbearia/'), ('Painel', '/portfolio/barbearia/painel/')], 'O site da Barbearia Navalha rolando')}
    {work('bocao', 'Bocão Burger', 'Visual de desenho animado, com mascote.', [(site, '/portfolio/bocao/')], 'O site do Bocão Burger rolando')}
    {work('burger', 'Na Chapa Burger', 'Cardápio com carrinho e painel da loja.', [(see, P + 'na-chapa-burger/')], 'Página inicial da Na Chapa Burger')}
    {work('maison-rose', 'Maison Rosé', 'Cardápio de bolos e encomenda guiada.', [(see, P + 'maison-rose/')], 'Página inicial da Maison Rosé')}
  </div>
</div></section>
<section class="sec page"><div class="wrap two"><h2>Feitiva Clinic</h2><div><p class="lead">Produto em desenvolvimento para clínicas com mais de um profissional: o paciente pede um dia pelo site e a equipe confirma no painel.</p><div class="acts"><a class="btn btn-2" href="{P}feitiva-clinic/">Ver o projeto</a></div></div></div></section>
{cta()}'''
    return page(P, 'Projetos | Feitiva', 'Site feito para cliente e demonstrações de vários ramos que você pode abrir e testar.', body)

def other():
    legal = (ROOT / 'tools/site/privacidade.html').read_text(encoding='utf-8')
    page('/privacidade/', 'Privacidade | Feitiva', 'Como a Feitiva trata os dados enviados pelo formulário de contato e pelas demonstrações.', legal)
    page('/404.html', 'Página não encontrada | Feitiva', 'Este endereço não existe no site da Feitiva.', f'''
<section class="page capa curta"><div class="wrap"><h1>Página não encontrada</h1><p class="lead">O endereço pode ter mudado ou sido digitado errado.</p>
<div class="acts"><a class="btn btn-1" href="/">Ir para o início</a><a class="btn btn-2" href="/projetos/">Ver os projetos</a></div></div></section>''', index=False)

if __name__ == '__main__':
    urls = [home(), projects(), *cases()]
    other()
    (ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + ''.join(f'<url><loc>{u}</loc></url>\n' for u in urls) + '</urlset>\n')
    print(len(urls) + 2, 'páginas geradas')
