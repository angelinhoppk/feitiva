import { withCatalog, bookUrl } from './site';
import { fallbackArt, addons } from '../lib/menu';
import { photos, imgTag } from '../lib/photos';
import { formatBRL, formatPrice, formatDuration, escapeHtml } from '../lib/format';

const host = document.querySelector<HTMLElement>('[data-catalog]')!;
const base = import.meta.env.BASE_URL;
document.querySelector('[data-addons]')!.innerHTML = addons.map((a) => `<li><span>${escapeHtml(a.name)}</span><b>+${formatBRL(a.cents)}</b></li>`).join('');

withCatalog(host, (c) => {
  host.innerHTML = c.categories.map((cat) => {
    const art = fallbackArt(cat.name);
    const media = art.photo
      ? `<div class="mont par-${art.par} cat__art">${imgTag(art.photo, { sizes: '(min-width: 900px) 340px, 90vw', pos: '50% 30%' })}</div>`
      : `<div class="mont par-${art.par} cat__art"><img src="${base}img/pes.svg" width="600" height="400" alt="Ilustração: pé com unhas terracota sobre fundo azul-céu e areia" loading="lazy" decoding="async"></div>`;
    void photos;
    const rows = cat.services.map((s) => `<li class="ledger__row">
      <div><div class="ledger__name">${escapeHtml(s.name)}</div>${s.description ? `<div class="ledger__incl">${escapeHtml(s.description)}</div>` : ''}</div>
      <div class="ledger__price">${escapeHtml(formatPrice(s.price_cents, s.price_is_from))}<span class="ledger__dur">${formatDuration(s.duration_min)}</span></div>
      <div class="ledger__act"><a class="btn btn-secondary" href="${bookUrl('?servico=' + s.id)}" aria-label="Agendar ${escapeHtml(s.name)}">Agendar</a></div></li>`).join('');
    return `<section class="cat" id="${art.slug}" aria-labelledby="c-${art.slug}"><div class="cat__head">${media}<div class="prose"><span class="moon" aria-hidden="true"></span><h2 id="c-${art.slug}" style="font-size:var(--fs-h2)">${escapeHtml(cat.name)}</h2>${art.intro ? `<p class="lead">${escapeHtml(art.intro)}</p>` : ''}<a class="btn" href="${bookUrl('?categoria=' + art.slug)}">${escapeHtml(art.verb)}</a></div></div><ul class="ledger">${rows}</ul></section>`;
  }).join('');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
