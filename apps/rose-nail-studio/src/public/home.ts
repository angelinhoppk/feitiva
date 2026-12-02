import { withCatalog, bookUrl } from './site';
import { homeGallery, photos, imgTag } from '../lib/photos';
import { fallbackArt } from '../lib/menu';
import { formatBRL, escapeHtml } from '../lib/format';
import { initHero } from './hero';

const hero = document.querySelector<HTMLElement>('[data-hero]');
if (hero) initHero(hero);

const base = import.meta.env.BASE_URL;
const strip = document.querySelector('[data-strip]')!;
strip.innerHTML = homeGallery.map((id) => {
  const p = photos[id];
  return `<li><a href="${base}galeria/#${id}">${imgTag(id, { sizes: '(min-width: 1100px) 400px, (min-width: 600px) 30vw, 100vw', cls: 'photo', pos: p.pos })}</a></li>`;
}).join('');

const rows = document.querySelector<HTMLElement>('[data-menu-rows]')!;
withCatalog(rows, (c) => {
  rows.innerHTML = `<div class="cards">${c.categories.filter((cat) => cat.services.length).map((cat) => {
    const art = fallbackArt(cat.name);
    const min = cat.services.reduce((a, s) => (s.price_cents < a.price_cents ? s : a), cat.services[0]);
    const img = art.photo
      ? imgTag(art.photo, { sizes: '(min-width: 1100px) 300px, (min-width: 600px) 45vw, 100vw', cls: 'photo', pos: art.pos })
      : '<div class="card-cat__blank" aria-hidden="true"></div>';
    return `<a class="card-cat" href="${base}servicos/#${art.slug}">${img}<span class="card-cat__row"><span class="card-cat__name">${escapeHtml(cat.name)}</span><span class="card-cat__from">a partir de ${formatBRL(min.price_cents)}</span></span></a>`;
  }).join('')}</div>`;
  document.querySelectorAll('[data-book]').forEach((a) => a.setAttribute('href', bookUrl()));
});
