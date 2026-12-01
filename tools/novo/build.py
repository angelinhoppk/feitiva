#!/usr/bin/env python3
"""Gera o site novo da Feitiva em ./out (publicado em feitiva.com.br/novo/)."""
import os, shutil, html, json
from urllib.parse import quote

B = os.environ.get('BASE', '/novo/')  # '/novo/' = staging (noindex); '/' = site principal
OUT = os.environ.get('OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'novo')
PROD = B == '/'
WA = 'https://wa.me/5511915367166?text=' + 'Ol%C3%A1%2C%20vim%20pelo%20site%20da%20Feitiva.'
MAIL = 'contact.feitiva@gmail.com'
wa = lambda t: 'https://wa.me/5511915367166?text=' + quote(t)
e = html.escape

STATUS = {'cli': ('●', 'Projeto de cliente', 'cli'), 'dev': ('◐', 'Produto em desenvolvimento', 'dev'), 'con': ('○', 'Projeto conceito', '')}

P = [
 dict(slug='consultorio-neuropsicologia', name='Consultório de neuropsicologia', st='cli', cats='sites sistemas integradas', short='Site + painel',
      desc='Site público e painel privado para um consultório de neuropsicologia: pedido de horário, agenda com vários períodos por dia e relatórios de sessão por paciente.',
      tags='Site · Painel · Agenda · Relatórios', stack='Vite · Supabase · Hostinger', para='Consultório de neuropsicologia',
      media=dict(kind='typo', big='Agenda, pacientes e relatórios num lugar só.', items=['Site', 'Painel', 'Agenda', 'Relatórios', 'Pedido de horário']),
      problem='Era preciso um site para apresentar o trabalho e receber pedidos de horário, e um painel para organizar agenda e relatórios num lugar só, com acesso restrito.',
      out=('O site apresenta o consultório.', 'Apresentação da profissional, página de avaliação neuropsicológica e pedido de horário online.'),
      inn=('O painel organiza a rotina.', 'Agenda com vários períodos no mesmo dia, pedidos vindos do site para confirmar e relatórios de sessão por paciente, com histórico de versões. Acesso restrito à equipe autorizada.'),
      feats=[('Agenda flexível', 'Mais de um período de atendimento por dia.'), ('Pedidos do site', 'Chegam como pendentes e são confirmados no painel.'), ('Relatórios de sessão', 'Por paciente, com histórico de versões.'), ('Acesso restrito', 'Regras de acesso no banco (RLS) em todas as tabelas.')],
      demo=None, demo_note='O painel guarda dados reais de pacientes, por isso não tem demonstração pública.',
      og=None),
 dict(slug='feitiva-clinic', name='Feitiva Clinic', st='dev', cats='sistemas integradas', short='Site + painel para clínicas',
      desc='Plataforma para clínicas: o paciente pede um dia pelo site e a clínica confirma horário e profissional no painel.',
      tags='Site · Painel · Multi-clínica', stack='Supabase · Vercel', para='Clínicas e consultórios',
      media=dict(kind='img', src='clinic-site', phone='clinic-mobile', bar='feitiva-clinic.vercel.app', alt='Site da Clínica Aurora, clínica de demonstração do Feitiva Clinic.'),
      admin=dict(src='clinic-admin', alt='Painel da Clínica Aurora com solicitações pendentes, profissionais, especialidades e agendamentos.'),
      problem='Muitas clínicas recebem pedidos de consulta por telefone, WhatsApp e Instagram ao mesmo tempo. Nada fica num lugar só, e quem confirma perde tempo procurando.',
      out=('O paciente conhece a clínica e pede um dia.', 'Especialidades, equipe e contato com a identidade de cada clínica. O pedido é conferido antes de ser enviado.'),
      inn=('A clínica confirma horário e profissional no painel.', 'Login para a equipe, regras de acesso no banco e cada clínica vendo apenas os próprios dados.'),
      feats=[('Agendamento online', 'O paciente escolhe a especialidade e o dia.'), ('Gestão de pedidos', 'Status de cada solicitação num lugar só.'), ('Equipe e especialidades', 'Cadastro feito pela própria clínica.'), ('Dados protegidos', 'Acesso por login e por clínica.')],
      demo='https://feitiva-clinic.vercel.app', demo_note='Clínica Aurora: ambiente de demonstração, só com dados fictícios.',
      og='https://feitiva.com.br/assets/img/clinic-site.webp'),
 dict(slug='maison-rose', name='Maison Rosé', st='con', cats='sites', short='Confeitaria',
      desc='Confeitaria com cardápio de bolos, bolo assinatura em camadas e encomenda que chega pronta no WhatsApp.',
      tags='Site · Encomendas', stack='HTML · CSS · JavaScript', para='Confeitarias e pâtisseries',
      media=dict(kind='photo', src='https://maison-rose.feitiva.com.br/img/hero-1600.webp', w=1600, h=900, phone='https://maison-rose.feitiva.com.br/img/hero-m.webp', pw=752, ph=941, bar='maison-rose.feitiva.com.br', alt='Bolo de framboesa da Maison Rosé, fotografia usada na página inicial do site.'),
      problem='Encomenda de bolo costuma virar uma conversa longa: sabor, tamanho, data, retirada. O site resolve isso antes de chegar no WhatsApp.',
      out=('O cliente escolhe o bolo e monta a encomenda.', 'Cardápio com preços, o bolo assinatura com as camadas por dentro e um formulário que manda o pedido pronto.'),
      feats=[('Cardápio com preços', 'Bolos organizados e fáceis de comparar.'), ('Bolo assinatura', 'As camadas mostradas por dentro.'), ('Encomenda guiada', 'Sabor, tamanho e data num formulário.'), ('Pedido no WhatsApp', 'A mensagem já sai completa.')],
      demo='https://maison-rose.feitiva.com.br/', demo_note='Marca fictícia, criada para demonstração.',
      og=f'https://maison-rose.feitiva.com.br/img/og.jpg', cap_d='maison-rose-desktop', cap_m='maison-rose-mobile'),
 dict(slug='na-chapa-burger', name='Na Chapa Burger', st='con', cats='sites', short='Hamburgueria',
      desc='Site de pedidos com painel da loja ao vivo: o pedido chega no painel e no WhatsApp, com preços, horário e taxas controlados pela loja. Sem taxa de aplicativo.',
      tags='Site · Pedidos', stack='HTML · CSS · JavaScript', para='Hamburguerias e delivery',
      media=dict(kind='img', src='hamburgueria-site', phone='hamburgueria-mobile', bar='Na Chapa Burger', alt='Site da hamburgueria Na Chapa Burger, em amarelo, com o hambúrguer Clássico em destaque num cartaz de papel.'),
      problem='Aplicativos de entrega cobram uma parte de cada pedido. Um cardápio próprio leva o cliente direto para o WhatsApp da loja.',
      out=('O cliente monta o pedido e envia.', 'Carrinho, taxa de entrega por bairro e aviso de aberto ou fechado conforme o horário.'),
      feats=[('Carrinho', 'Itens, quantidades e observações.'), ('Taxa por bairro', 'Calculada antes de enviar.'), ('Aberto ou fechado', 'Segue o horário da loja.'), ('Painel da loja', 'Pedidos ao vivo, cardápio, horário e relatório.')],
      demo=B.replace('/novo/', '/') + 'portfolio/hamburgueria/', demo_note='Marca fictícia, criada para demonstração.',
      og='https://feitiva.com.br/assets/img/hamburgueria-site.webp'),
 dict(slug='rose-nail-studio', name='Rosé Nail Studio', st='con', cats='sites', short='Estúdio de unhas',
      desc='Serviços com preço, galeria e agendamento em que a cliente escolhe serviço, dia e período.',
      tags='Site · Agendamento', stack='HTML · CSS · JavaScript', para='Estúdios de beleza',
      media=dict(kind='img', src='unhas-site', phone='unhas-mobile', bar='Rosé Nail Studio', alt='Site do estúdio de unhas Rosé Nail Studio, em branco e rosa.'),
      problem='Responder um por um quanto custa e se tem horário toma o dia de quem atende. O site responde as duas perguntas antes da conversa.',
      out=('A cliente escolhe o serviço e o horário.', 'Serviços com preço, galeria de trabalhos e um pedido de agendamento que chega no WhatsApp do estúdio.'),
      feats=[('Serviços com preço', 'Sem precisar perguntar.'), ('Galeria', 'Trabalhos do estúdio em destaque.'), ('Agendamento', 'Serviço, dia e período.'), ('Pedido no WhatsApp', 'Chega pronto para confirmar.')],
      demo='/portfolio/unhas/', demo_note='Marca fictícia, criada para demonstração.',
      og='https://feitiva.com.br/assets/img/unhas-site.webp'),
 dict(slug='kori', name='Kōri', st='con', cats='sites', short='Marca de bebidas',
      desc='Marca de bebidas geladas: cardápio por categoria, sacola, lojas com horário e edição limitada com contagem regressiva.',
      tags='Site · Pedidos', stack='HTML · CSS · JavaScript', para='Marcas de bebidas e cafeterias',
      media=dict(kind='photo', src='https://images.unsplash.com/photo-1676506739319-70bff65bfc48?auto=format&fit=crop&w=1600&h=1000&q=80', w=1600, h=1000, phone='https://images.unsplash.com/photo-1659865659288-a3d10b9edcdd?auto=format&fit=crop&w=700&q=80', pw=700, ph=1049, palt='Matcha cloud, bebida do cardápio da Kōri.', bar='Kōri', alt='Bebida gelada servida no gelo, imagem de abertura do site da Kōri.'),
      problem='Uma marca com várias lojas precisa mostrar o cardápio, onde comprar e o que é novidade, sem parecer um catálogo genérico.',
      out=('O cliente escolhe a bebida e a loja.', 'Cardápio por categoria, sacola de pedidos, lojas com horário de funcionamento e uma edição limitada com contagem regressiva.'),
      feats=[('Cardápio por categoria', 'Fácil de navegar no celular.'), ('Sacola', 'Pedido montado antes de enviar.'), ('Lojas e horários', 'Aberto ou fechado em cada uma.'), ('Edição limitada', 'Com contagem regressiva.')],
      demo='/demos/kori/', demo_note='Marca fictícia, criada para demonstração.',
      og=f'https://feitiva.com.br{B}assets/img/kori-desktop.webp', cap_d='kori-desktop', cap_m='kori-mobile'),
]
# corrige o link da hamburgueria (fica na raiz do site atual)
P[3]['demo'] = '/portfolio/hamburgueria/'
BY = {p['slug']: p for p in P}


def media(m, ratio='16/10', lazy=True, phone=True, dark=False):
    ld = ' loading="lazy"' if lazy else ' fetchpriority="high"'
    if m['kind'] == 'img':
        ph = f'<div class="phone"><img src="/assets/img/{m["phone"]}.webp" alt="" width="600" height="1298"{ld} decoding="async"></div>' if phone and m.get('phone') else ''
        return (f'<div class="shot{" dark" if dark else ""}"><div class="bar"><span>{e(m["bar"])}</span></div>'
                f'<div style="position:relative;aspect-ratio:{ratio}"><img src="/assets/img/{m["src"]}.webp" alt="{e(m["alt"])}" width="1600" height="1000"{ld} decoding="async">{ph}</div></div>')
    if m['kind'] == 'photo':
        return (f'<div class="shot"><div class="bar"><span>{e(m["bar"])}</span></div>'
                f'<div style="aspect-ratio:{ratio}"><img src="{e(m["src"])}" alt="{e(m["alt"])}" width="{m["w"]}" height="{m["h"]}"{ld} decoding="async"></div></div>')
    if m['kind'] == 'live':
        return (f'<div class="shot"><div class="bar"><span>{e(m["bar"])}</span></div>'
                f'<div class="live" style="aspect-ratio:{ratio};background:{m["bg"]}" data-w="1440" data-h="900">'
                f'<iframe src="{m["src"]}" title="{e(m["title"])}" loading="lazy" tabindex="-1" aria-hidden="true" scrolling="no"></iframe></div></div>')
    items = ''.join(f'<li>{e(i)}</li>' for i in m['items'])
    return f'<div class="shot typo" style="aspect-ratio:{ratio}"><p class="big">{e(m["big"])}</p><ul>{items}</ul></div>'


def phone_media(m, ratio='4/5'):
    """Versão vertical: tela de celular real ou prévia ao vivo em largura de celular."""
    if m['kind'] == 'img' and m.get('phone'):
        return f'<div class="shot" style="aspect-ratio:{ratio}"><img src="/assets/img/{m["phone"]}.webp" alt="{e(m["alt"])} No celular." width="600" height="1298" loading="lazy" decoding="async"></div>'
    if m['kind'] == 'photo':
        return f'<div class="shot" style="aspect-ratio:{ratio}"><img src="{e(m["phone"])}" alt="{e(m.get("palt", m["alt"]))}" width="{m["pw"]}" height="{m["ph"]}" loading="lazy" decoding="async"></div>'
    if m['kind'] == 'live':
        return (f'<div class="shot"><div class="live" style="aspect-ratio:{ratio};background:{m["bg"]}" data-w="390" data-h="844">'
                f'<iframe src="{m["src"]}" title="{e(m["title"])} No celular." loading="lazy" tabindex="-1" aria-hidden="true" scrolling="no"></iframe></div></div>')
    return media(m, ratio)


def poster(p, ratio):
    """Sem captura real disponível: capa da marca + prévia ao vivo só depois do clique."""
    m = p['media']
    return (f'<div class="shot poster" style="aspect-ratio:{ratio};background:{m["bg"]}" data-src="{m["src"]}" data-title="{e(m["title"])}" data-w="{1440 if ratio == "16/10" else 390}" data-h="{900 if ratio == "16/10" else 844}">'
            f'<p class="pn">{e(p["name"])}</p><button type="button" class="pv">Ver prévia ao vivo</button></div>')


CAPS = {'d': (792, 495, '16/10', 'no computador'), 'm': (390, 844, '390/844', 'no celular')}


def capture(p, k, ratio=None, lazy=True):
    """Real screenshot of the live project site, taken from the browser (no mock frames)."""
    w, h, r, where = CAPS[k]
    src = f'{B}assets/img/{p["cap_" + k]}.webp'
    return (f'<div class="ph" style="aspect-ratio:{ratio or r}"><img src="{src}" alt="Captura da página inicial do site {e(p["name"])} {where}." '
            f'width="{w}" height="{h}"{LZ if lazy else ""} decoding="async"></div><figcaption>Captura real do site {where}</figcaption>')


def tag(p):
    s = STATUS[p['st']]
    return f'<span class="tag {s[2]}">{s[0]} {s[1]}</span>'


def page(title, desc, body, path, cur='', og='https://feitiva.com.br/assets/img/clinic-site.webp', ld=None):
    nav = [('Projetos', B + 'projetos/'), ('Soluções', B + '#solucoes'), ('Processo', B + '#processo'), ('Estúdio', B + '#estudio'), ('Contato', B + '#contato')]
    nv = ''.join(f'<a href="{u}"{" aria-current=page" if cur == n else ""}><span class="k">0{i+1}</span>{n}</a>' for i, (n, u) in enumerate(nav))
    mv = ''.join(f'<li><a href="{u}"{" aria-current=page" if cur == n else ""}><span class="k">0{i+1}</span>{n}</a></li>' for i, (n, u) in enumerate(nav))
    return f'''<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(desc)}">
{'<link rel="canonical" href="https://feitiva.com.br' + B + path + '">' if PROD else '<meta name="robots" content="noindex">'}
<meta name="theme-color" content="#F3F2EE">
<meta property="og:type" content="website"><meta property="og:locale" content="pt_BR">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="https://feitiva.com.br{B}{path}">
{f'<meta property="og:image" content="{og}">' if og else ''}
<link rel="icon" type="image/svg+xml" href="/assets/img/favicon.svg">
<link rel="preload" href="/assets/fonts/cormorant-garamond-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/albert-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="{B}assets/site.css">
<script>document.documentElement.classList.add("js")</script>
{f'<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>' if ld else ''}
</head>
<body>
<a class="skip" href="#conteudo">Pular para o conteúdo</a>
<header class="hdr"><div class="wrap">
<a class="logo" href="{B}" aria-label="Feitiva, início">FEITIVA<span class="dot">.</span></a>
<nav class="nav" aria-label="Principal">{nv}</nav>
<a class="hdr-cta" href="{WA}" target="_blank" rel="noopener"><i aria-hidden="true"></i>Iniciar projeto</a>
<button class="menu-btn" type="button" aria-expanded="false" aria-controls="mmenu"><span class="lbl" aria-hidden="true">Menu</span><span class="ln" aria-hidden="true"></span><span class="sr">Abrir menu</span></button>
</div></header>
<div class="mmenu" id="mmenu" hidden>
<nav aria-label="Menu"><ol>{mv}</ol></nav>
<a class="m-cta" href="{WA}" target="_blank" rel="noopener">Iniciar projeto pelo WhatsApp <span aria-hidden="true">→</span></a>
<div class="m-meta"><span class="m-mono" aria-hidden="true">F<span class="dot">.</span></span><a href="mailto:{MAIL}">{MAIL}</a><a href="https://instagram.com/feitiva.br" target="_blank" rel="noopener">Instagram @feitiva.br</a></div>
</div>
<main id="conteudo">
{body}
</main>
<footer class="ftr"><div class="wrap">
<div style="display:flex;flex-direction:column;gap:10px"><span class="mono">F<span class="dot">.</span></span><span style="letter-spacing:.32em;color:#f3f2ee">FEITIVA</span><span>Sites e sistemas sob medida</span></div>
<nav aria-label="Rodapé"><a href="{B}projetos/">Projetos</a><a href="{B}#solucoes">Soluções</a><a href="{WA}" target="_blank" rel="noopener">WhatsApp</a><a href="https://instagram.com/feitiva.br" target="_blank" rel="noopener">Instagram</a><a href="mailto:{MAIL}">{MAIL}</a></nav>
<p style="align-self:flex-end">© 2026 Feitiva</p>
</div></footer>
<script src="/assets/js/config.js" defer></script>
<script src="{B}assets/site.js" defer></script>
</body>
</html>
'''


def write(path, s):
    full = os.path.join(OUT, path)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    open(full, 'w', encoding='utf-8').write(s)


IMG = '/assets/img/'
LZ = ' loading="lazy"'


def pimg(src, w, h, alt, ratio=None, cls='', lazy=True):
    r = f' style="aspect-ratio:{ratio}"' if ratio else ''
    return f'<div class="ph {cls}"{r}><img src="{e(src)}" alt="{e(alt)}" width="{w}" height="{h}"{LZ if lazy else ""} decoding="async"></div>'


def pcap(n, p, lead):
    st = STATUS[p['st']]
    u = f'{B}projetos/{p["slug"]}/'
    return (f'<header class="pj-cap"><span class="pj-n">{n:02d}</span>'
            f'<h3 class="pj-t"><a href="{u}">{e(p["name"])}</a></h3>'
            f'<p class="pj-d">{e(lead)}</p>'
            f'<p class="pj-m"><span class="tag {st[2]}">{st[0]} {st[1]}</span><span>{e(p["tags"])}</span></p>'
            f'<a class="pj-go" href="{u}" aria-hidden="true" tabindex="-1">Ver projeto <span>→</span></a></header>')


def work():
    mr, cl, nc, rn, ko, ne = (BY[k] for k in ('maison-rose', 'feitiva-clinic', 'na-chapa-burger', 'rose-nail-studio', 'kori', 'consultorio-neuropsicologia'))
    MR = 'https://maison-rose.feitiva.com.br/img/'
    UN = 'https://images.unsplash.com/photo-'
    drinks = [('1767471716700-2b3aa77b1ab6', '#cfe3a8', 'Kōri latte'), ('1659865659288-a3d10b9edcdd', '#f5dc8a', 'Matcha cloud'),
              ('1497534446932-c925b458314e', '#f4b6c4', 'Berry fizz'), ('1648775948447-78c34dd56090', '#ffc7a6', 'Cocoa shake')]
    dk = ''.join(f'<li style="background:{c}"><img src="{UN}{i}?auto=format&fit=crop&w=500&h=620&q=75" alt="{e(n)}, bebida do cardápio da Kōri." width="500" height="620" loading="lazy" decoding="async"><span>{e(n)}</span></li>' for i, c, n in drinks)
    u = lambda p: f'{B}projetos/{p["slug"]}/'
    return f'''<section class="work" aria-labelledby="work-t"><div class="wrap">
<div class="sec-head"><h2 class="serif h2" id="work-t">Projetos</h2><a class="link" href="{B}projetos/">Índice completo ({len(P)}) <span aria-hidden="true">→</span></a></div>
</div>

<article class="pj pj-maison" data-rv><div class="wrap grid">
<a class="m-hero" href="{u(mr)}" tabindex="-1" aria-hidden="true">{pimg(MR + 'hero-1600.webp', 1600, 900, '', '21/9')}</a>
{pcap(1, mr, 'Pâtisserie com fotografia em rosa empoeirado, bolo assinatura em camadas e encomenda guiada até o WhatsApp.')}
<div class="m-d1">{pimg(MR + 'bolo-cortado.webp', 900, 900, 'Bolo da Maison Rosé cortado, mostrando as camadas.', '1/1')}</div>
<figure class="m-d2 capt">{capture(mr, 'm', '4/5')}</figure>
</div></article>

<article class="pj pj-clinic" data-rv><div class="wrap grid">
{pcap(2, cl, 'Produto integrado: o paciente pede um dia pelo site e a clínica confirma horário e profissional no painel.')}
<figure class="c-adm"><figcaption>Painel da clínica · solicitações de agendamento</figcaption>{pimg(IMG + 'clinic-admin.webp', 1600, 1000, 'Painel da Clínica Aurora com solicitações pendentes, profissionais, especialidades e a lista de agendamentos com status.', '16/10')}</figure>
<figure class="c-mob"><figcaption>Site do paciente</figcaption>{pimg(IMG + 'clinic-mobile.webp', 600, 1298, 'Site da Clínica Aurora no celular.', '9/16')}</figure>
<p class="c-note"><i aria-hidden="true"></i>Clínica Aurora: demonstração com dados fictícios.</p>
</div></article>

<article class="pj pj-chapa" data-rv><div class="wrap grid">
<p class="ch-word" aria-hidden="true">Na Chapa</p>
<div class="ch-mob">{pimg(IMG + 'hamburgueria-mobile.webp', 600, 1298, 'Cardápio da Na Chapa Burger no celular.', '9/17')}</div>
<div class="ch-desk">{pimg(IMG + 'hamburgueria-site.webp', 1600, 1000, 'Site da hamburgueria Na Chapa Burger, em amarelo, com o hambúrguer Clássico em destaque num cartaz de papel.', '16/10')}</div>
{pcap(3, nc, 'Cardápio com carrinho, taxa por bairro e aviso de aberto ou fechado. O pedido sai pronto para o WhatsApp.')}
</div></article>

<article class="pj pj-nail" data-rv><div class="wrap grid">
<p class="n-word" aria-hidden="true"><em>Rosé</em> Nail Studio</p>
<div class="n-desk">{pimg(IMG + 'unhas-site.webp', 1600, 1000, 'Site do Rosé Nail Studio, em branco e rosa, com a foto de unhas feitas.', '16/10')}</div>
<div class="n-mob">{pimg(IMG + 'unhas-mobile.webp', 600, 1298, 'Agendamento do Rosé Nail Studio no celular.', '9/19')}</div>
{pcap(4, rn, 'Serviços com preço, galeria e um agendamento em que a cliente escolhe serviço, dia e período.')}
</div></article>

<article class="pj pj-kori" data-rv><div class="wrap grid">
<figure class="k-hero capt">{capture(ko, 'm', '4/5')}</figure>
<ul class="k-drinks" aria-label="Cardápio da Kōri">{dk}</ul>
{pcap(5, ko, 'Marca de bebidas geladas: cada bebida tem a sua cor, com sacola de pedidos e lojas com horário.')}
<p class="k-note">À esquerda, captura real do site. As fotos das bebidas são do Unsplash e são as mesmas usadas no site da Kōri. <a href="/demos/kori/" target="_blank" rel="noopener">Abrir o site ↗</a></p>
</div></article>

<article class="pj pj-neuro" data-rv><div class="wrap grid">
{pcap(6, ne, 'Site público e painel privado para uma profissional de neuropsicologia, publicados e em uso.')}
<div class="ne-flow" aria-label="Como o projeto funciona">
<div><p class="eyebrow">Site público</p><ul><li>Apresentação da profissional</li><li>Avaliação neuropsicológica</li><li>Pedido de horário online</li></ul></div>
<span class="ne-arrow" aria-hidden="true">→</span>
<div><p class="eyebrow">Painel da profissional</p><ul><li>Agenda com vários períodos por dia</li><li>Relatórios de sessão por paciente</li><li>Acesso restrito à equipe</li></ul></div>
</div>
<p class="ne-note">O painel guarda dados reais de pacientes, por isso não mostramos telas dele.</p>
</div></article>
</section>'''


def cta():
    types = ['Website ou landing page', 'Sistema ou painel administrativo', 'Site integrado a um sistema', 'Automação de processos', 'Feitiva Clinic', 'Ainda não sei']
    opts = ''.join(f'<option>{t}</option>' for t in types)
    return f'''<section class="sec" id="contato"><div class="wrap grid cta">
<div class="cta-h"><h2 class="serif">Tem um projeto em <em>mente</em><span class="dot">?</span></h2>
<p>Conte o que você precisa. Respondemos com os próximos passos e um orçamento claro.</p>
<p class="cta-direct"><a class="link" href="{WA}" target="_blank" rel="noopener">WhatsApp (11) 91536-7166</a><a class="link" href="mailto:{MAIL}">{MAIL}</a></p></div>
<p class="cform-nojs">O formulário precisa de JavaScript. Fale com a gente pelo WhatsApp ou pelo e-mail ao lado.</p>
<form class="cform" data-contact-form novalidate>
<div class="field"><label for="cf-name">Nome</label><input id="cf-name" name="name" type="text" autocomplete="name" required maxlength="120"><p class="field-error" id="cf-name-error"></p></div>
<div class="field"><label for="cf-company">Empresa</label><input id="cf-company" name="company" type="text" autocomplete="organization" required maxlength="120"><p class="field-error" id="cf-company-error"></p></div>
<div class="field"><label for="cf-email">E-mail</label><input id="cf-email" name="email" type="email" autocomplete="email" required maxlength="160"><p class="field-error" id="cf-email-error"></p></div>
<div class="field"><label for="cf-type">Tipo de projeto</label><select id="cf-type" name="projectType" required><option value="">Selecione</option>{opts}</select><p class="field-error" id="cf-type-error"></p></div>
<div class="field wide"><label for="cf-message">O que você precisa</label><textarea id="cf-message" name="message" rows="5" required maxlength="2000" placeholder="O que você quer resolver, quem vai usar e se existe algum prazo."></textarea><p class="field-error" id="cf-message-error"></p></div>
<div class="hp" aria-hidden="true"><label for="cf-website">Deixe este campo em branco</label><input id="cf-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
<div class="wide cform-foot"><button class="btn" type="submit" data-submit>Enviar mensagem</button><p class="form-status" data-form-status role="status" aria-live="polite"></p></div>
</form>
</div></section>'''


def home():
    mr, cl, nc, rn, ko = BY['maison-rose'], BY['feitiva-clinic'], BY['na-chapa-burger'], BY['rose-nail-studio'], BY['kori']
    def cap(p, size=''):
        return f'<div class="cap"><div><p class="t">{e(p["name"])}</p><p class="d">{e(p["short"])}</p></div>{tag(p)}</div>'
    # (título, problema, o que entra, o que muda, prazo, mensagem do WhatsApp). Só o que a Feitiva já entrega ou já decidiu.
    sol = [('Sites e landing pages', 'Quando o cliente procura você no Google e não encontra nada que passe confiança.',
            ['Design próprio, sem template', 'Pensado primeiro para o celular', 'Pedido, agendamento ou encomenda direto no WhatsApp', 'Título, descrição e imagem de compartilhamento para Google e redes', 'Publicação no seu domínio'],
            'Quem chega pelo Google ou pelo Instagram entende o que você faz, vê preço e foto, e já começa a conversa com o pedido pronto.',
            'Site de uma página: 7 a 14 dias depois de receber fotos e textos.', 'Olá! Quero conversar sobre um site para o meu negócio.'),
           ('Sistemas administrativos', 'Quando a agenda vive no caderno e os pedidos se perdem no WhatsApp.',
            ['Login por pessoa, com função de administrador ou equipe', 'Agenda, cadastros e histórico', 'Relatórios com exportação para planilha', 'Regras de acesso no próprio banco de dados', 'Funciona no computador e no celular'],
            'Pedidos, horários e histórico num lugar só, que qualquer pessoa da equipe consulta sem depender de quem anotou.',
            'Prazo e valor definidos depois da primeira conversa, a partir das telas necessárias.', 'Olá! Quero conversar sobre um sistema/painel para a minha empresa.'),
           ('Plataformas integradas', 'Quando o site e a operação precisam falar a mesma língua, sem retrabalho.',
            ['O site público e o painel da equipe no mesmo projeto', 'O pedido feito no site chega no painel', 'A equipe confirma e responde de lá', 'Cada empresa vê só os próprios dados'],
            'Ninguém copia pedido de uma conversa para uma planilha: o que o cliente envia já está no lugar onde a equipe trabalha.',
            'Prazo e valor definidos depois da primeira conversa.', 'Olá! Quero conversar sobre um site integrado a um sistema.'),
           ('Automação', 'Quando alguém passa horas repetindo a mesma tarefa toda semana.',
            ['Mensagens prontas a partir de um formulário', 'Relatórios e exportações sem montar à mão', 'Ligação entre ferramentas que você já usa'],
            'A tarefa repetida passa a acontecer sozinha, e o tempo volta para o atendimento.',
            'Escopo definido depois de entender a tarefa.', 'Olá! Quero conversar sobre automatizar uma tarefa.'),
           ('Desenvolvimento sob medida', 'Quando nenhuma ferramenta pronta encaixa no jeito que a sua empresa trabalha.',
            ['Começa pela rotina real de quem vai usar', 'Telas desenhadas e aprovadas antes do código', 'Entregas em partes, com link de prévia'],
            'Você não adapta a empresa ao software. O software é feito do jeito que a empresa já funciona.',
            'Escopo, prazo e valor por escrito antes de começar.', 'Olá! Tenho uma ideia de sistema sob medida.')]
    solh = ''.join(f'''<li class="sol-row" data-rv><details><summary class="grid"><span class="num">0{i+1}</span><h3>{a}</h3><p>{b}</p><span class="pm" aria-hidden="true"></span></summary>
<div class="grid sol-body"><div class="sb-in"><p class="eyebrow">O que entra</p><ul>{''.join(f'<li>{x}</li>' for x in inc)}</ul></div>
<div class="sb-out"><p class="eyebrow">O que muda no dia a dia</p><p>{ben}</p><p class="sb-time">{t}</p><a class="link" href="{wa(m)}" target="_blank" rel="noopener">Conversar sobre isso no WhatsApp <span aria-hidden="true">→</span></a></div></div></details></li>''' for i, (a, b, inc, ben, t, m) in enumerate(sol))
    proc = [('Conversa', 'Entendemos o negócio, quem vai usar e o que precisa ser resolvido.', 'Escopo, prazo e valor por escrito'),
            ('Layout', 'Você vê o desenho das telas antes de qualquer linha de código e aprova.', 'Telas aprovadas'),
            ('Construção', 'Desenvolvemos e mostramos o andamento num link de teste.', 'Link de prévia'),
            ('Ajustes e publicação', 'Rodadas de ajuste combinadas e publicação no seu domínio.', 'Projeto no ar'),
            ('Acompanhamento', 'Depois de publicado, o site ou sistema continua com quem fez.', 'Pequenas alterações e suporte pelo WhatsApp')]
    proch = ''.join(f'<li><span class="num">0{i+1}</span><h3>{a}</h3><p>{b}</p><p class="pr-out"><span class="sr">Resultado: </span>{c}</p></li>' for i, (a, b, c) in enumerate(proc))
    steps = [('O cliente pede no site', 'Escolhe o serviço, o dia ou o produto. Os dados são conferidos antes do envio.'),
             ('Chega no painel', 'A equipe vê o pedido na hora, com login e acesso só aos dados do próprio negócio.'),
             ('A equipe confirma', 'Define horário e responsável, ou aceita e prepara o pedido.'),
             ('O cliente recebe a resposta', 'Pelo WhatsApp, com um toque, sem copiar e colar.')]
    st = ''.join(f'<li><span class="num">0{i+1}</span><h3>{a}</h3><p>{b}</p></li>' for i, (a, b) in enumerate(steps))
    body = f'''<section class="hero"><div class="wrap grid">
<div class="hero-txt">
<p class="kicker">Estúdio de design e engenharia · Brasil</p>
<h1><span class="l">Design que se sente.</span> <span class="l s">Sistemas que funcionam.</span></h1>
<p class="lead">Criamos o site que o seu cliente vê e o painel que a sua equipe usa todo dia, no mesmo projeto.</p>
<div class="acts"><a class="btn" href="{WA}" target="_blank" rel="noopener">Iniciar projeto</a><a class="link" href="{B}projetos/">Ver projetos <span aria-hidden="true">→</span></a></div>
</div>
<figure class="hero-vis" aria-label="Feitiva Clinic: site da clínica e painel da equipe">
<div class="site shot"><span class="tagl">A · Site da clínica</span><img src="/assets/img/clinic-site.webp" alt="Site da Clínica Aurora, demonstração do Feitiva Clinic, com o botão para agendar consulta." width="1600" height="1000" fetchpriority="high" decoding="async"></div>
<div class="adm shot dark"><span class="tagl">B · Painel da equipe</span><img src="/assets/img/hero-panel.webp" alt="Painel da Clínica Aurora: indicadores de solicitações pendentes, profissionais e especialidades." width="760" height="462" decoding="async"></div>
<figcaption><i aria-hidden="true"></i>Feitiva Clinic: o pedido feito em A chega em B. Demonstração com dados fictícios.</figcaption>
</figure>
</div></section>

<section class="band" id="estudio"><div class="wrap grid">
<h2 class="serif">Duas metades<br>do mesmo <em>trabalho</em>.</h2>
<div class="col"><p class="eyebrow">Por fora</p><ul><li>Sites institucionais</li><li>Landing pages</li><li>Cardápios e pedidos</li><li>Agendamento online</li></ul></div>
<div class="col"><p class="eyebrow">Por dentro</p><ul><li>Painéis administrativos</li><li>Agendas e pacientes</li><li>Relatórios</li><li>Automações</li></ul></div>
</div></section>

{work()}

<section class="sec" id="como-funciona" style="padding-top:0"><div class="wrap grid" style="border-top:1px solid var(--line);padding-top:clamp(64px,8vw,96px)">
<div style="grid-column:1/span 4" class="hw"><p class="eyebrow" style="margin-bottom:16px">Do site ao painel</p><h2 class="serif" style="font-size:clamp(38px,3.6vw,50px);line-height:1.05">Como um pedido atravessa o sistema.</h2></div>
<ol class="steps" data-rv>{st}</ol>
</div></section>

<section class="sol" id="solucoes"><div class="wrap sec">
<h2 class="serif h2" style="margin-bottom:16px">Soluções</h2>
<p class="sol-lead">Toque em cada linha para ver o que entra e o que muda no dia a dia.</p>
<ul>{solh}</ul>
</div></section>

<section class="sec proc" id="processo" aria-labelledby="proc-t"><div class="wrap">
<div class="grid proc-h"><h2 class="serif h2" id="proc-t">Como trabalhamos</h2><p>Cinco etapas, com uma entrega clara em cada uma. Você aprova o desenho antes do código e acompanha tudo por um link de teste.</p></div>
<ol class="proc-l">{proch}</ol>
<div class="proc-cta"><a class="btn" href="{WA}" target="_blank" rel="noopener">Começar pela conversa</a><a class="link" href="#contato">Ou escreva pelo formulário</a></div>
</div></section>
{cta()}'''
    write('index.html', page('Feitiva | Design que se sente. Sistemas que funcionam.', 'Estúdio de design e engenharia: criamos o site que o seu cliente vê e o painel que a sua equipe usa, no mesmo projeto.', body, '', ld={'@context': 'https://schema.org', '@type': 'ProfessionalService', 'name': 'Feitiva', 'url': 'https://feitiva.com.br/', 'description': 'Sites e sistemas sob medida: o site que o cliente vê e o painel que a equipe usa.', 'email': MAIL, 'telephone': '+55 11 91536-7166', 'areaServed': 'BR', 'sameAs': ['https://instagram.com/feitiva.br']}))


THUMB = {
    'consultorio-neuropsicologia': None,
    'feitiva-clinic': ('/assets/img/clinic-admin.webp', 1600, 1000, 'Painel do Feitiva Clinic com solicitações de agendamento.'),
    'maison-rose': (B + 'assets/img/maison-rose-desktop.webp', 792, 495, 'Captura da página inicial do site da Maison Rosé.'),
    'na-chapa-burger': ('/assets/img/hamburgueria-site.webp', 1600, 1000, 'Site da Na Chapa Burger.'),
    'rose-nail-studio': ('/assets/img/unhas-site.webp', 1600, 1000, 'Site do Rosé Nail Studio.'),
    'kori': (B + 'assets/img/kori-desktop.webp', 792, 495, 'Captura da página inicial do site da Kōri.'),
}
KIND = {'sites': 'Website', 'sistemas': 'Sistema', 'integradas': 'Solução integrada'}


def thumb(p, lazy=True):
    t = THUMB[p['slug']]
    if not t:
        return f'<div class="ix-typo"><p>{e(p["media"]["big"])}</p><span>Site público · Painel privado</span></div>'
    return f'<img src="{e(t[0])}" alt="{e(t[3])}" width="{t[1]}" height="{t[2]}"{LZ if lazy else ""} decoding="async">'


def projetos():
    defs = [('todos', 'Todos'), ('sites', 'Websites'), ('sistemas', 'Sistemas'), ('integradas', 'Soluções integradas')]
    cnt = lambda k: len(P) if k == 'todos' else sum(k in p['cats'].split() for p in P)
    fb = ''.join(f'<button type="button" data-filter="{k}" aria-pressed="{str(k == "todos").lower()}">{l}<span>{cnt(k)}</span></button>' for k, l in defs)
    rows = ''
    for i, p in enumerate(P):
        st = STATUS[p['st']]
        kinds = ' · '.join(KIND[c] for c in p['cats'].split())
        rows += (f'<li class="ix-row" data-cats="{p["cats"]}">'
                 f'<a class="ix-a" href="{B}projetos/{p["slug"]}/">'
                 f'<span class="ix-n">{i+1:02d}</span><span class="ix-nm">{e(p["name"])}</span>'
                 f'<span class="ix-k">{e(kinds)}</span><span class="ix-st tag {st[2]}">{st[0]} {st[1]}</span><span class="ix-ar" aria-hidden="true">→</span></a>'
                 f'<p class="ix-d">{e(p["desc"])}</p>'
                 f'<div class="ix-th" aria-hidden="true">{thumb(p)}</div></li>')
    body = f'''<section class="wrap grid pintro"><h1 class="serif ph1">Projetos<span class="dot">.</span></h1>
<p>Sites, painéis e plataformas. Cada projeto diz o que é: trabalho de cliente, produto em desenvolvimento ou projeto conceito, feito para mostrar o que sabemos fazer.</p></section>
<div class="filters"><div class="wrap"><div class="in" role="group" aria-label="Filtrar projetos">{fb}
<span class="legend">● Projeto de cliente &nbsp; ◐ Em desenvolvimento &nbsp; ○ Conceito</span></div></div></div>
<p class="sr" id="fstatus" aria-live="polite"></p>
<section class="wrap grid ix" aria-label="Índice de projetos">
<ol class="ix-list">{rows}</ol>
<div class="ix-pv" aria-hidden="true"><div class="ix-frame">{thumb(P[1], False)}</div><p class="ix-cap">Feitiva Clinic</p></div>
</section>'''
    write('projetos/index.html', page('Projetos | Feitiva', 'Sites, painéis administrativos e plataformas desenvolvidos pela Feitiva.', body, 'projetos/', 'Projetos'))


def case(i, p):
    nxt = P[(i + 1) % len(P)]
    m = p['media']
    hero = media(m, ratio='21/9', lazy=False, phone=False)
    side_imgs = ''
    if p.get('cap_d'):
        side_imgs = (f'<figure class="m1 capt" data-rv>{capture(p, "d")}</figure>'
                     f'<figure class="m2 capt" data-rv>{capture(p, "m")}</figure>')
    elif m['kind'] in ('img', 'live', 'photo'):
        side_imgs = f'<div class="m1" data-rv>{media(m, phone=False)}</div><div class="m2" data-rv>{phone_media(m, "9/19")}</div>'
    else:
        side_imgs = f'<div class="m1" style="grid-column:6/span 7" data-rv>{media(m)}</div>'
    feats = ''.join(f'<li><h3>{a}</h3><p>{b}</p></li>' for a, b in p['feats'])
    if p.get('inn'):
        adm = ''
        if p.get('admin'):
            adm = f'<div class="m shot dark" data-rv><div class="bar"><span>Painel administrativo</span></div><div style="aspect-ratio:16/9"><img src="/assets/img/{p["admin"]["src"]}.webp" alt="{e(p["admin"]["alt"])}" width="1600" height="1000" loading="lazy" decoding="async"></div></div>'
        inside = f'''<section class="band inside"><div class="wrap grid">
<div class="h"><p class="eyebrow">Por dentro · a equipe</p><h2 class="serif">{e(p["inn"][0])}</h2></div>
<p class="p">{e(p["inn"][1])}</p>{adm}<ul class="feats">{feats}</ul></div></section>'''
    else:
        inside = f'<section class="wrap light" style="padding-bottom:clamp(64px,8vw,96px)"><p class="eyebrow" style="margin-bottom:24px">Funcionalidades</p><ul class="feats">{feats}</ul></section>'
    if p['demo']:
        ext = p['demo'].startswith('http')
        demo = f'<a class="btn" href="{p["demo"]}" target="_blank" rel="noopener">Abrir a demonstração <span aria-hidden="true">&nbsp;↗</span><span class="sr"> (abre em nova aba)</span></a>'
        dh = 'Teste você mesmo.'
    else:
        demo, dh = f'<a class="btn ghost" href="{WA}" target="_blank" rel="noopener">Quero algo parecido</a>', 'Um sistema real, em uso.'
    body = f'''<section class="wrap grid cintro">
<p class="st num">{STATUS[p["st"]][0]} {STATUS[p["st"]][1]} · <a class="link quiet" href="{B}projetos/" style="font-size:13px">Todos os projetos</a></p>
<h1 class="serif ph1">{e(p["name"])}</h1>
<dl><dt>Tipo</dt><dd>{e(p["short"])}</dd><dt>Para</dt><dd>{e(p["para"])}</dd><dt>Tecnologia</dt><dd>{e(p["stack"])}</dd></dl>
</section>
<section class="wrap">{hero}</section>
<section class="wrap grid problem"><p class="eyebrow">O problema</p><p class="big" data-rv>{e(p["problem"])}</p></section>
<section class="wrap grid side2"><div class="txt"><p class="eyebrow" style="color:var(--amber-ink)">Por fora · o cliente</p><h2 class="serif">{e(p["out"][0])}</h2><p>{e(p["out"][1])}</p></div>{side_imgs}</section>
{inside}
<section class="wrap demo"><div><p class="eyebrow">Demonstração</p><h2 class="serif">{dh}</h2><p class="note">{e(p["demo_note"])}</p></div>{demo}</section>
<a class="wrap next" href="{B}projetos/{nxt["slug"]}/"><span><span class="eyebrow" style="display:block;margin-bottom:16px">Próximo projeto</span><span class="t">{e(nxt["name"])}</span></span><span style="font-size:28px" aria-hidden="true">→</span></a>'''
    og = p['og'] if 'og' in p else 'https://feitiva.com.br/assets/img/clinic-site.webp'
    write(f'projetos/{p["slug"]}/index.html', page(f'{p["name"]} | Projetos Feitiva', p['desc'], body, f'projetos/{p["slug"]}/', 'Projetos', og))


if __name__ == '__main__':
    shutil.rmtree(OUT, ignore_errors=True)
    src = os.path.join(os.path.dirname(__file__), 'src')
    shutil.copytree(os.path.join(src, 'img'), os.path.join(OUT, 'assets', 'img'))
    for f in ('site.css', 'site.js'):
        os.makedirs(os.path.join(OUT, 'assets'), exist_ok=True)
        shutil.copy(os.path.join(src, f), os.path.join(OUT, 'assets', f))
    home(); projetos()
    for i, p in enumerate(P):
        case(i, p)
    if PROD:  # só o site principal é indexado
        urls = [''] + ['projetos/'] + [f'projetos/{p["slug"]}/' for p in P]
        write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'<url><loc>https://feitiva.com.br/{u}</loc></url>\n' for u in urls) + '</urlset>\n')
        write('robots.txt', 'User-agent: *\nDisallow: /novo/\n\nSitemap: https://feitiva.com.br/sitemap.xml\n')
    for r, _, fs in os.walk(OUT):
        for f in fs:
            print(os.path.relpath(os.path.join(r, f), OUT), os.path.getsize(os.path.join(r, f)))
