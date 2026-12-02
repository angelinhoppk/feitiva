import { withCatalog, bookUrl } from './site';
import '../styles/services.css';
import { fallbackArt, addons } from '../lib/menu';
import { imgTag } from '../lib/photos';
import { formatBRL, formatDuration, escapeHtml } from '../lib/format';

const host = document.querySelector<HTMLElement>('[data-catalog]')!;
const chips = document.querySelector<HTMLElement>('[data-cat-chips]');
document.querySelector('[data-addons]')!.innerHTML = addons.map((a) => `<li><span>${escapeHtml(a.name)}</span><b>+ ${escapeHtml(formatBRL(a.cents))}</b></li>`).join('');

const ARROW = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

withCatalog(host, (c) => {
  const cats = c.categories.map((cat) => ({ cat, art: fallbackArt(cat.name) }));
  if (chips) chips.innerHTML = cats.map(({ cat, art }) => `<a href="#${art.slug}">${escapeHtml(cat.name)}</a>`).join('');
  host.innerHTML = cats.map(({ cat, art }) => {
    const media = art.photo ? imgTag(art.photo, { sizes: '(min-width: 900px) 440px, 100vw', pos: art.pos, cls: 'photo' }) : '';
    const rows = cat.services.map((s) => `<li><a href="${bookUrl('?servico=' + s.id)}">
      <span class="svc__main"><span class="svc__name"><span class="sr-only">Agendar </span>${escapeHtml(s.name)}</span>${s.description ? `<span class="svc__desc">${escapeHtml(s.description)}</span>` : ''}</span>
      <span class="svc__meta">${s.price_is_from ? '<span class="svc__from">a partir de</span>' : ''}<span class="svc__price">${escapeHtml(formatBRL(s.price_cents))}</span><span class="svc__dur">${formatDuration(s.duration_min)}</span></span>${ARROW}</a></li>`).join('');
    return `<section class="svc" id="${art.slug}" aria-labelledby="c-${art.slug}"><div class="svc__side">${media}<h2 id="c-${art.slug}">${escapeHtml(cat.name)}</h2>${art.intro ? `<p>${escapeHtml(art.intro)}</p>` : ''}</div><ul class="svc__list">${rows}</ul></section>`;
  }).join('');
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
});
