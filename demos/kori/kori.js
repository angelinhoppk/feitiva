
{
/* =====================================================================
   DADOS: 17 bebidas (IDs e preços do original), famílias e lojas.
   ===================================================================== */
const FAM = {
  cafe:{nome:"Café gelado",cor:"var(--cobalto)",fundo:"cobalto"},
  matcha:{nome:"Matcha",cor:"var(--lima)",fundo:"lima"},
  shakes:{nome:"Shakes",cor:"var(--rosa)",fundo:"rosa"},
  frutas:{nome:"Frutas",cor:"var(--tangerina)",fundo:"tangerina"}
};
const P = {
  "kori-latte":{nome:"Kōri Latte",preco:22,fam:"cafe",desc:"Espresso duplo, leite gelado, creme adoçado",frase:"Espresso duplo, leite gelado e uma nuvem de creme.",alt:"espresso se misturando ao leite gelado num copo alto com gelo",capa:"espresso se misturando ao leite gelado num copo alto com gelo e a marca Kōri"},
  "the-cloud":{nome:"A Nuvem",preco:23,fam:"cafe",desc:"Cold brew, creme salgado, açúcar mascavo",alt:"cold brew com gelo e creme por cima, salpicado de açúcar mascavo"},
  "espresso-tonic":{nome:"Espresso Tônica",preco:18,fam:"cafe",desc:"Espresso sobre água tônica com casca de laranja",alt:"tônica com gelo, espresso por cima e casca de laranja em espiral"},
  "vanilla-cold-foam":{nome:"Cold Foam de Baunilha",preco:21,fam:"cafe",desc:"Cold brew com espuma gelada de baunilha",alt:"cold brew com espuma clara escorrendo e uma fava de baunilha ao lado"},
  "dirty-horchata":{nome:"Horchata com Espresso",preco:24,fam:"cafe",desc:"Leite de arroz e canela com uma dose de espresso",novo:1,alt:"bebida clara de arroz com espresso escorrendo e canela em pau ao lado"},
  "matcha-cloud":{nome:"Matcha Nuvem",preco:24,fam:"matcha",desc:"Matcha de Uji, leite de aveia, baunilha",frase:"Matcha de Uji batido na hora com leite de aveia e baunilha.",alt:"matcha verde e leite em espiral num copo com gelo",capa:"matcha verde e leite em espiral num copo com gelo e a marca Kōri"},
  "golden-hour":{nome:"Hora Dourada",preco:25,fam:"matcha",desc:"Matcha sobre cúrcuma, gengibre e coco",alt:"matcha verde sobre uma camada amarela de cúrcuma e coco"},
  "matcha-tonic":{nome:"Matcha Tônica",preco:21,fam:"matcha",desc:"Matcha sobre água tônica e limão",alt:"matcha sobre água tônica com gelo e uma rodela de limão"},
  "strawberry-matcha":{nome:"Matcha com Morango",preco:26,fam:"matcha",desc:"Purê de morango, leite e matcha por cima",novo:1,alt:"camadas de purê de morango, leite e matcha"},
  "cocoa-shake":{nome:"Shake de Cacau",preco:26,fam:"shakes",desc:"Cacau 70%, sorvete de baunilha, chantilly",frase:"Cacau 70%, sorvete de baunilha e chantilly.",alt:"shake de chocolate com chantilly e raspas de chocolate",capa:"shake de chocolate com chantilly e raspas de chocolate num copo com a marca Kōri"},
  "burnt-honey":{nome:"Shake de Mel Tostado",preco:27,fam:"shakes",desc:"Mel caramelizado, baunilha, flor de sal",alt:"shake claro com fios de mel, chantilly e um pedaço de favo por cima"},
  "pistachio-shake":{nome:"Shake de Pistache",preco:27,fam:"shakes",desc:"Pasta de pistache tostado, baunilha, castanhas",novo:1,alt:"shake verde-claro com chantilly e pistache picado"},
  "cookie-shake":{nome:"Cookies & Cream",preco:25,fam:"shakes",desc:"Cookies escuros batidos com sorvete de baunilha",alt:"shake claro com pedaços de biscoito escuro e um biscoito inteiro por cima"},
  "berry-fizz":{nome:"Fizz de Morango",preco:19,fam:"frutas",desc:"Morango, limão, hortelã, água com gás",frase:"Morango, limão e hortelã com água com gás.",alt:"soda vermelha com morangos, limão e hortelã",capa:"soda vermelha com morangos, limão e hortelã num copo com a marca Kōri"},
  "yuzu-mint":{nome:"Refresco de Yuzu e Hortelã",preco:18,fam:"frutas",desc:"Yuzu, pepino e hortelã com gelo",alt:"soda clara com fita de pepino, raspas cítricas e hortelã"},
  "orange-blossom":{nome:"Fizz de Laranja e Flor de Laranjeira",preco:18,fam:"frutas",desc:"Laranja, água de flor de laranjeira, soda",alt:"soda laranja com rodelas de laranja e flores brancas"},
  "strawberry-cloud":{nome:"Nuvem de Morango",preco:26,fam:"frutas",desc:"Morango macerado, baunilha, leite gelado, chantilly",edicao:1,alt:"leite com morango macerado, chantilly e um morango inteiro por cima"}
};
// Estoque: o original não tinha bebidas indisponíveis. Para marcar uma, use esgotado:1 no item acima.
const LOJAS = {
  pin:{nome:"Kōri Pinheiros",h:[[9,20],[7,21],[7,21],[7,21],[7,21],[7,21],[8,22]]},
  jar:{nome:"Kōri Jardins",h:[[10,19],[8,20],[8,20],[8,20],[8,20],[8,20],[9,21]]},
  vm:{nome:"Kōri Vila Madalena",h:[[11,22],[9,22],[9,22],[9,22],[9,23],[9,23],[10,23]]}
};
const MAX = 10; // limite por bebida nesta demonstração

/* =====================================================================
   AJUDANTES
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const money = (n) => "R$ " + n.toFixed(n % 1 ? 2 : 0).replace(".", ",");
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const mqReduz = matchMedia("(prefers-reduced-motion: reduce)");
const reduz = () => mqReduz.matches;
const store = { get(k){ try { return sessionStorage.getItem(k); } catch { return null; } }, set(k,v){ try { sessionStorage.setItem(k,v); } catch {} } };
const altDe = (id) => `${P[id].nome}: ${P[id].alt}, sobre fundo ${FAM[P[id].fam].fundo}`;
// Capa: cartazes 1122 x 1402 com a marca, um por sabor do índice
const preparaPic = (pic, id) => {
  const img = $("img", pic);
  
  img.src = `vid/capa-${id}-poster.webp`; img.alt = `${P[id].nome}: ${P[id].capa}, sobre fundo ${FAM[P[id].fam].fundo}`;
};

/* =====================================================================
   CAPA: índice de sabores. O estado muda na hora; só a foto anima.
   ===================================================================== */
const capa = $("#capa"), indice = $(".indice"), sabores = $$("[data-sabor]", indice);
const foto = $('[data-capa="foto"]'), base = $(".camada-base", foto), linha = $(".linha-camadas", foto), pagDir = $(".pag-dir");
const addCapa = $("[data-capa-add]");
let atual = "kori-latte", pend = null;
/* Cena: vídeo curto do sabor ativo (Google Flow), mudo, uma vez, por cima da foto que já está na tela.
   Só carrega o sabor ativo. Movimento reduzido ou economia de dados: nada toca sozinho; o botão deixa ver. */
// Vídeos do Google Flow (Veo 3.1, 720p, 9:16), mantidos inteiros: o Flow já aproxima o copo,
// então o quadro entra pela altura e as laterais recebem o primeiro quadro desfocado.
const CENAS = Object.fromEntries(["kori-latte", "matcha-cloud", "cocoa-shake", "berry-fizz"].map(id => [id, `vid/capa-${id}`]));
const video = $(".cena", foto);
const economia = () => !!(navigator.connection && navigator.connection.saveData);
let cenaDe = null;
// Estende a luz e os reflexos do próprio pôster até os limites da capa.
const scenery=document.createElement('canvas');
scenery.className='scenery';scenery.setAttribute('aria-hidden','true');
capa.prepend(scenery);
const backdrop=scenery.getContext('2d');
const still=base.querySelector('img');
function paintScene(source){
 const still=source instanceof HTMLImageElement?source:base.querySelector("img");
 if(!backdrop||!still.naturalWidth)return;
 const a=capa.getBoundingClientRect(),b=foto.getBoundingClientRect();
 if(!b.width||!a.width)return;
 const k=Math.min(1,1250/a.width),w=b.width*k,h=b.height*k,x=(b.left-a.left)*k,y=(b.top-a.top)*k;
 const W=scenery.width=Math.ceil(a.width*k),H=scenery.height=Math.ceil(a.height*k);
 const sw=still.naturalWidth,sh=still.naturalHeight;
 const ctx=backdrop;
 ctx.drawImage(still,x,y,w,h);
 // A margem mais próxima continua as linhas da bancada. A luz distante fica difusa.
 for(const side of [-1,1]){
  ctx.save();ctx.translate(side<0?x:x+w,y);ctx.scale(side,1);
  const span=side<0?x:W-x-w;
  const sx=side<0?0:sw*.87;
  if(side>0){ctx.translate(span,0);ctx.scale(-1,1)}
  ctx.drawImage(still,sx,0,sw*.13,sh,0,0,span+1,h);
  ctx.restore();
 }
 if(y>0)ctx.drawImage(scenery,0,Math.ceil(y)+1,W,Math.ceil(h*.018),0,0,W,y+2);
 if(H>y+h)ctx.drawImage(scenery,0,Math.floor(y+h*.975),W,Math.max(1,Math.floor(h*.022)),0,y+h-1,W,H-y-h+2);
}
still.addEventListener('load',paintScene);
const observeScene=new ResizeObserver(paintScene);observeScene.observe(capa);observeScene.observe(foto);paintScene();
const screenDrink = document.createElement("div");
screenDrink.className="screen-drink";
foto.insertBefore(screenDrink,base);
screenDrink.append(base,video);
let rafDrink;
function frameDrink(){
 cancelAnimationFrame(rafDrink);
 const t=Number.isFinite(video.duration)?Math.min(1,video.currentTime/video.duration):0;
 const zoom=reduz()?1:1+0.16*(1-t*t*(3-2*t));
 video.style.transform="scale("+zoom+")";
 if(!video.paused&&!video.ended)rafDrink=requestAnimationFrame(frameDrink);
}
video.addEventListener("playing",frameDrink);
video.addEventListener("seeked",frameDrink);
video.addEventListener("ended",frameDrink);
mqReduz.addEventListener('change', () => {
  if (reduz()) {
    video.pause();
    video.classList.remove("on");
  } else if (cenaDe && !economia()) tocaCena();
});
const paraCena = () => {request?.abort(); video.classList.remove("on"); cancelAnimationFrame(rafDrink); if (!video.paused) video.pause();  cenaDe = null; };
const preparaCena = (id, auto) => {
  if (!CENAS[id] || !video.play) {  return; }
  if (cenaDe !== id) { cenaDe = id; video.poster = CENAS[id] + "-poster.webp"; video.removeAttribute("src"); video.load(); }
  
  const pode = auto && !reduz() && !economia();
  if(pode) tocaCena();
};
// o arquivo só é pedido quando a cena vai tocar (automática ou pelo botão): economia de dados não baixa nada antes
let request, localUrl;
const carregaCena = async (id) => {
  const path='vid/'+id+(matchMedia('(max-width:720px)').matches||economia()?'-396':'-630')+'.mp4';
  if(video.hasAttribute('src') && video.dataset.path===path)return true;
  request?.abort();
  if(localUrl){URL.revokeObjectURL(localUrl);localUrl=null}
  let source=path;
  // Servidores locais simples podem nao aceitar requisicoes parciais.
  if(['localhost','127.0.0.1'].includes(location.hostname)){
    const controller=request=new AbortController();
    try{
      const r=await fetch(path,{signal:controller.signal});
      if(!r.ok)throw Error();
      const file=await r.blob();
      if(controller.signal.aborted||id!==cenaDe)return false;
      source=localUrl=URL.createObjectURL(file);
    }catch{if(controller.signal.aborted||id!==cenaDe)return false}
  }
  video.dataset.path=path;
  
  
  video.src = source; video.preload = "auto"; return true;
};
const tocaCena = async () => {
  const id = cenaDe; if (!id) return;
  if(!await carregaCena(id)||id!==cenaDe)return;
  video.currentTime = video.ended ? 0 : video.currentTime;
  const pr = video.play();
  pr && pr.catch(() => { if (cenaDe === id) { video.classList.remove("on"); } });
};
video.addEventListener("playing", () => { if (cenaDe !== atual) return; video.classList.add("on"); });
video.addEventListener("error", () => { video.classList.remove("on");  if (cenaDe) delete CENAS[cenaDe]; cenaDe = null; });

const trocaFoto = (id) => {
  // troca rápida: a troca anterior termina no lugar (ou é descartada se a foto ainda estava decodificando)
  if (pend) { const { nova, id: idV, anim } = pend; if (anim) { anim.cancel(); preparaPic(base, idV); } nova.remove(); linha.getAnimations().forEach(a => a.cancel()); pend = null; }
  paraCena();
  if (reduz() || !base.animate) { preparaPic(base, id); preparaCena(id, false); return; }
  const nova = base.cloneNode(true); nova.classList.replace("camada-base", "camada-nova");
  preparaPic(nova, id); const img = $("img", nova); img.removeAttribute("fetchpriority");
  screenDrink.insertBefore(nova, video); const esta = { nova, id, anim: null }; pend = esta;
  // a linha do ō só atravessa a foto quando a próxima bebida já está decodificada
  (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => {
    if (pend !== esta) return;
    paintScene(img);
    if(!reduz())scenery.animate([{opacity:.15},{opacity:1}],{duration:450});
    const dur = 560, ease = "cubic-bezier(.2,.8,.2,1)";
    esta.anim = nova.animate([{ clipPath: "circle(0% at 50% 52%)" }, { clipPath: "circle(80% at 50% 52%)" }], { duration: dur, easing: ease, fill: "forwards" });
    linha.animate([{ top: "0%", opacity: 1 }, { top: "100%", opacity: 1 }], { duration: dur, easing: ease });
    esta.anim.onfinish = () => { if (pend !== esta) return; preparaPic(base, id); nova.remove(); pend = null; preparaCena(id, true); };
  });
};
const escolheSabor = (id, foco) => {
  if (!Object.hasOwn(P,id) || id === atual) { if (foco) sabores.find(s => s.dataset.sabor === id).focus(); return; }
  atual = id; const p = P[id];
  const title=document.getElementById("capa-titulo");title.textContent=p.nome.replace(/ (\S+)$/, '\n$1');
  capa.dataset.drink=id;
  document.body.dataset.flavor=id;
  if(!foco && foto.getBoundingClientRect().top < 56 && !reduz()){
    foto.scrollIntoView({block:'start',behavior:'smooth'});
  }
  if(!reduz() && title.animate) title.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'none'}],{duration:380,easing:'ease-out'});
  sabores.forEach(s => { const on = s.dataset.sabor === id; s.setAttribute("aria-selected", on); s.tabIndex = on ? 0 : -1; if (on && foco) s.focus(); });
  $("#capa-painel").setAttribute("aria-labelledby", "sabor-" + id);
  $('[data-capa="frase"]').textContent = p.frase;
  $('[data-capa="nome"]').textContent = p.nome;
  $('[data-capa="preco"]').textContent = money(p.preco);
  $('[data-capa="rotulo"]').textContent = ` ${p.nome} à sacola`;
  $('[data-capa="anuncio"]').textContent = `${p.nome}, ${money(p.preco)}`;
  pagDir.style.setProperty("--fam", FAM[p.fam].cor);
  trocaFoto(id);if(!$(".familia[data-fam="+p.fam+"]").hidden)mostraDestaque(id);
};
sabores.forEach((s, i) => {
  s.addEventListener("click", () => escolheSabor(s.dataset.sabor));
  s.addEventListener("keydown", e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (d) { e.preventDefault(); escolheSabor(sabores[(i + d + sabores.length) % sabores.length].dataset.sabor, true); }
    else if (e.key === "Home" || e.key === "End") { e.preventDefault(); escolheSabor(sabores[e.key === "Home" ? 0 : sabores.length - 1].dataset.sabor, true); }
  });
});
// O CTA lê o sabor no momento do clique: adiciona exatamente o produto visível
addCapa.addEventListener("click", () => addSacola(atual, addCapa));
// Fotos dos outros sabores: só depois da carga, ou quando a pessoa chega perto do índice
let preCarregado = false;
const preCarrega = () => { if (economia()||preCarregado) return; preCarregado = true; sabores.forEach(s => { const id = s.dataset.sabor; if (id === atual) return; const tmp = new Image(); tmp.src = CENAS[id] + "-poster.webp"; }); };
indice.addEventListener("pointerenter", preCarrega, { once: true });
indice.addEventListener("focusin", preCarrega, { once: true });
requestAnimationFrame(() => {
  if (!pend && !cenaDe) preparaCena(atual, true);
});

const pickupOptions = document.querySelectorAll('[data-pick]');
const pickupRadios = document.querySelectorAll('input[name="bar"]');
function showPickup(value) {
  document.getElementById('erro-bar').hidden = true;
  for (const radio of pickupRadios) radio.removeAttribute('aria-describedby');
  for (const button of pickupOptions) {
    const chosen = button.dataset.pick === value;
    button.setAttribute('aria-pressed', String(chosen));
    button.firstChild.nodeValue = chosen ? 'Retirada selecionada' : 'Retirar aqui';
  }
}
for (const button of pickupOptions) {
  button.addEventListener('click', () => {
    for (const radio of pickupRadios) radio.checked = radio.value === button.dataset.pick;
    showPickup(button.dataset.pick);
  });
}
for (const radio of pickupRadios) radio.addEventListener('change', () => showPickup(radio.value));
/* =====================================================================
   CARDÁPIO: filtros de família e foto em destaque (clique, sem hover)
   ===================================================================== */
const filtros = $(".filtros"), status = $("[data-lista-status]"), destaque = $("[data-destaque]");
filtros.hidden = false;
const mostraDestaque = (id) => {
  const img = $("img", destaque);
  if(!reduz()&&img.animate)img.animate([{opacity:.28,transform:'scale(1.045)'},{opacity:1,transform:'scale(1)'}],{duration:450,easing:'ease-out'});
  img.srcset = `img/${id}-360.webp 360w, img/${id}-555.webp 555w`; img.src = `img/${id}-555.webp`; img.alt = altDe(id);
  destaque.style.setProperty("--fam", FAM[P[id].fam].cor);
  $('[data-destaque="nome"]').textContent = P[id].nome; $('[data-destaque="preco"]').textContent = money(P[id].preco);
  $('[data-destaque="desc"]').textContent = P[id].desc;
  const dqAdd = $('[data-destaque="add"]'); dqAdd.dataset.add = id; dqAdd.setAttribute("aria-label", `Adicionar ${P[id].nome} à sacola`);
  $$(".ver").forEach(b => b.setAttribute("aria-pressed", b.dataset.ver === id));
};
$$(".ver").forEach(b => b.addEventListener("click", () => mostraDestaque(b.dataset.ver)));
$$("[data-filtro]", filtros).forEach(b => b.addEventListener("click", () => {
  const f = b.dataset.filtro;
  $$("[data-filtro]", filtros).forEach(x => x.setAttribute("aria-pressed", x === b));
  let n = 0, primeiro = null;
  $$(".familia").forEach(fam => { const on = f === "tudo" || fam.dataset.fam === f; fam.hidden = !on; if (on) { n += $$(".item", fam).length; primeiro = primeiro || $(".item", fam).dataset.id; } });
  status.textContent = f === "tudo" ? `Mostrando as ${n} bebidas.` : `Mostrando ${n} bebidas de ${FAM[f].nome}.`;
  if(primeiro)mostraDestaque(primeiro);
}));

/* =====================================================================
   SACOLA: persistente (localStorage), limites, remoção, retirada simulada
   ===================================================================== */
const CHAVE = "kori-sacola-v1";
const sacola = new Map();
const salva = () => { try { localStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(sacola))); } catch {} };
const carrega = () => {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE) || "{}");
    if(d && typeof d==='object'&&!Array.isArray(d))for(const [id,q] of Object.entries(d)){
      if(Object.hasOwn(P,id)&&!P[id].esgotado&&Number.isSafeInteger(q)&&q>0)sacola.set(id,Math.min(q,MAX));
    }
  } catch { /* dado corrompido ou armazenamento bloqueado: começa vazia */ }
};
const gaveta = $("#sacola"), veu = $(".veu"), aviso = $(".aviso"), msg = $("[data-sacola-msg]");
let ultimoFoco = null, avisoT = 0, inertes = [];
const etapa = (nome) => $$("[data-etapa]", gaveta).forEach(e => e.hidden = e.dataset.etapa !== nome);
const renderSacola = () => {
  const itens = [...sacola.entries()];
  const n = itens.reduce((a, [, q]) => a + q, 0), total = itens.reduce((a, [id, q]) => a + P[id].preco * q, 0);
  $(".sacola-n").textContent = n;
  $(".sacola-btn").setAttribute("aria-label", `Abrir sacola, ${n} ${n === 1 ? "item" : "itens"}`);
  $(".sacola-total").textContent = money(total);
  const list=$('.sacola-lista');list.replaceChildren();
  const el=(tag,parent,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e};
  if(!itens.length)el('li',list,'vazia','Sua sacola está vazia. Escolha uma bebida no balcão.');
  for(const [id,q] of itens){
    const p=P[id],li=el('li',list),img=el('img',li);
    img.src='img/'+id+'-160.webp';img.alt='';
    const info=el('div',li);el('h3',info,'',p.nome);
    const controls=el('div',info,'qtd');
    const btn=(key,text,label)=>{
      const b=el('button',controls,key==='remover'?'remover':'',text);
      b.type='button';b.dataset[key]=id;b.setAttribute('aria-label',label+' '+p.nome);return b
    };
    btn('menos','−','Tirar um');
    el('span',controls,'n',q).setAttribute('aria-label','Quantidade de '+p.nome+': '+q);
    btn('mais','+','Mais um').disabled=q>=MAX;btn('remover','Remover','Remover');
    el('span',li,'preco',money(q*p.preco));
  }
  $("[data-ir-retirada]").disabled = !itens.length;
};
const avisoButton = aviso.querySelector("button");
function hideNotice() {
  clearTimeout(avisoT);
  aviso.classList.remove("on");
  avisoButton.disabled = true;
}
function mostraAviso(text) {
  clearTimeout(avisoT);
  $(".aviso-txt").textContent = text;
  avisoButton.disabled = false;
  aviso.classList.add("on");
  avisoT = setTimeout(() => {
    if (!aviso.matches(":focus-within")) hideNotice();
  }, 4200);
}
avisoButton.addEventListener("blur", hideNotice);

const addSacola = (id, btn) => {
  if (!Object.hasOwn(P,id) || P[id].esgotado) return;
  const q = sacola.get(id) || 0;
  if (q >= MAX) { mostraAviso(`Limite de ${MAX} ${P[id].nome} por pedido nesta demonstração`); return; }
  sacola.set(id, q + 1); salva(); renderSacola();
  mostraAviso(`Você adicionou ${P[id].nome} à sacola (${q + 1} no total)`);
  if (btn && btn.classList.contains("add")) { btn.classList.add("feito"); setTimeout(() => btn.classList.remove("feito"), 700); }
};
const muda = (id, d, foco) => {
  const q = (sacola.get(id) || 0) + d;
  if (q > MAX) { msg.textContent = `Limite de ${MAX} por bebida nesta demonstração.`; return; }
  q > 0 ? sacola.set(id, q) : sacola.delete(id); salva(); renderSacola();
  msg.textContent = q > 0 ? `${P[id].nome}: ${q}.` + (q === MAX ? ` Limite de ${MAX} por bebida.` : "") : `Você removeu ${P[id].nome} da sacola.`;
  const alvo = foco && $(`[${foco}="${id}"]`, gaveta);
  (alvo && !alvo.disabled ? alvo : $(`[data-menos="${id}"]`, gaveta) || $(".fechar", gaveta)).focus();
};
document.addEventListener("click", e => {
  const a = e.target.closest("[data-add]"); if (a) return addSacola(a.dataset.add, a);
  const m = e.target.closest("[data-mais]"); if (m) return muda(m.dataset.mais, 1, "data-mais");
  const l = e.target.closest("[data-menos]"); if (l) return muda(l.dataset.menos, -1, "data-menos");
  const r = e.target.closest("[data-remover]"); if (r) { const id = r.dataset.remover; sacola.delete(id); salva(); renderSacola(); msg.textContent = `Você removeu ${P[id].nome} da sacola.`; return $(".fechar", gaveta).focus(); }
  if (e.target.closest("[data-abrir-sacola]")) return abreSacola();
  if (e.target.closest("[data-fechar-sacola]")) return fechaSacola();
});
const abreSacola = () => {
  ultimoFoco = document.activeElement; hideNotice();
  gaveta.inert = false; msg.textContent = "";
  etapa("sacola"); renderSacola();
  gaveta.classList.add("on"); veu.classList.add("on"); gaveta.setAttribute("aria-hidden", "false");
  inertes = [...document.body.children].filter(el => el !== gaveta && el !== veu && el.tagName !== "SCRIPT" && !el.inert); inertes.forEach(el => el.inert = true);
  document.body.style.overflow = "hidden";
  $(".fechar", gaveta).focus();
};
const fechaSacola = () => {
  if (!gaveta.classList.contains("on")) return;
  gaveta.inert = true;
  gaveta.classList.remove("on"); veu.classList.remove("on"); gaveta.setAttribute("aria-hidden", "true");
  inertes.forEach(el => el.inert = false); inertes = []; document.body.style.overflow = "";
  const volta = ultimoFoco && ultimoFoco.isConnected && !ultimoFoco.closest(".aviso") ? ultimoFoco : $(".sacola-btn");
  volta.focus();
};
$("[data-ir-retirada]").addEventListener("click", () => { if (!sacola.size) return; etapa("retirada"); $("#erro-bar").hidden = true; $("legend", gaveta).focus(); });
$("[data-voltar]").addEventListener("click", () => { etapa("sacola"); $("[data-ir-retirada]").focus(); });
$(".retirada").addEventListener("submit", e => {
  e.preventDefault();
  if (!sacola.size) {
    etapa("sacola");
    msg.textContent = "A sacola foi esvaziada em outra aba.";
    $(".fechar", gaveta).focus();
    return;
  }
  const sel = $('input[name="bar"]:checked', gaveta), err = $("#erro-bar");
  if (!sel) { err.hidden = false; $$('input[name="bar"]', gaveta).forEach(i => i.setAttribute("aria-describedby", "erro-bar")); $('input[name="bar"]', gaveta).focus(); return; }
  err.hidden = true;
  // Ponto de integração: aqui o pedido iria para o sistema real (iFood, Square, API própria). Nada é enviado.
  const n = [...sacola.values()].reduce((a, q) => a + q, 0), total = [...sacola.entries()].reduce((a, [id, q]) => a + P[id].preco * q, 0);
  const cod = "K-" + String(Math.floor(1000 + Math.random() * 9000));
  $("[data-pronto-texto]").textContent = `Pedido de demonstração ${cod}: ${n} ${n === 1 ? "bebida" : "bebidas"}, ${money(total)}, retirada em ${LOJAS[sel.value].nome}. Nada foi enviado nem cobrado. A sacola foi esvaziada.`;
  sacola.clear(); salva(); renderSacola(); e.target.reset();
  showPickup(null);
  etapa("pronto"); $(".pronto h3", gaveta).focus();
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && gaveta.classList.contains("on")) fechaSacola(); });
addEventListener("storage", e => { if (e.key === CHAVE) { sacola.clear(); carrega(); renderSacola(); } });
carrega(); renderSacola();

/* Textos legais */
const legal = $("#legal");
const LEGAL = {
 privacy:["Privacidade","A sacola guarda os códigos e as quantidades das bebidas neste navegador. Para apagar a seleção, remova os itens ou conclua a simulação. A abertura é lembrada durante a sessão. A página não pede nome, endereço ou cartão. Ao abrir um mapa, você visita o Google Maps."],
 terms:["Termos da demonstração","A Kōri é uma marca fictícia criada pela Feitiva. Os preços, as lojas e os horários são ilustrativos. Simular uma retirada não faz reserva, não envia um pedido e não gera cobrança. As descrições dos ingredientes não servem como orientação sobre alergias."]
};
$$("[data-legal]").forEach(b => b.addEventListener("click", () => { const [t, p] = LEGAL[b.dataset.legal]; legal.querySelector("h2").textContent = t; legal.querySelector("p").textContent = p; legal.showModal(); legal.querySelector("button").focus(); }));
$("[data-fechar-legal]").addEventListener("click", () => legal.close());

function updateBars(){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',weekday:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const local=Object.fromEntries(parts.map(({type,value})=>[type,value]));
 const day=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(local.weekday);
 const now=Number(local.hour)+Number(local.minute)/60;
 $$('[data-loja]').forEach(li=>{
   const [from,to]=LOJAS[li.dataset.loja].h[day],on=now>=from&&now<to;
   const el=$('[data-status]',li);el.hidden=false;el.textContent=on?'Aberto até '+to+'h':'Fechado agora';el.classList.toggle('aberta',on);
 });
}
updateBars();setInterval(updateBars,60000);
/* Navegação: sublinhado do ō na seção visível */
if ("IntersectionObserver" in window) {
  const links = $$("[data-spy]");
  const marca = (id) => links.forEach(a => a.dataset.spy === id ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current"));
  const io = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) marca(en.target.id); }), { rootMargin: "-45% 0px -50% 0px" });
  [capa, ...links.map(a => document.getElementById(a.dataset.spy))].forEach(s => s && io.observe(s));
}

if('IntersectionObserver' in window){
 const reveal=new IntersectionObserver(entries=>entries.forEach(e=>{
   if(!e.isIntersecting)return;
   reveal.unobserve(e.target);
   if(!reduz()&&e.target.animate)e.target.animate([{opacity:0.5,transform:'translateY(22px)'},{opacity:1,transform:'none'}],{duration:560,easing:'ease-out'});
 }),{threshold:.12});
 $$('.secao-cab,.edicao .txt,.loja').forEach(e=>reveal.observe(e));
}
}
