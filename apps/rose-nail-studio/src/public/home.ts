import { withCatalog, bookUrl, hoursTable, addressBlock, contactActions } from './site';
import { homeGallery, photos, imgTag } from '../lib/photos';
import { fallbackArt } from '../lib/menu';
import { formatBRL, formatDuration, escapeHtml } from '../lib/format';

const base = import.meta.env.BASE_URL;
const strip = document.querySelector('[data-strip]')!;
strip.innerHTML = homeGallery.map((id, i) => {
  const p = photos[id];
  const bars = ['var(--rose-claro)', 'var(--mostarda)', 'var(--salvia)', 'var(--ceu)'];
  return `<li><a class="shot" href="${base}galeria/#${id}" style="--bar:${bars[i % 4]}"><span class="shot__img">${imgTag(id, { sizes: '(min-width: 700px) 280px, 72vw' })}</span><span class="shot__cap">${escapeHtml(p.cat)} · ${escapeHtml(p.caption)}</span></a></li>`;
}).join('');

const rows = document.querySelector<HTMLElement>('[data-menu-rows]')!;
const thumbs: Record<string, string> = {
  'Mãos': imgTag('02', { sizes: '72px', pos: '50% 30%' }), 'Alongamentos': imgTag('04', { sizes: '72px', pos: '50% 25%' }),
  'Nail art': imgTag('10', { sizes: '72px', pos: '50% 40%' }), 'Pés': `<img src="${base}img/pes.svg" width="600" height="400" alt="Ilustração: pé com unhas terracota sobre fundo azul-céu e areia" loading="lazy" decoding="async">`,
};
withCatalog(rows, (c) => {
  document.querySelectorAll('[data-area]').forEach((e) => (e.textContent = `Esmalteria · ${(c.studio.area ?? 'bairro a definir').toLowerCase()}`));
  rows.innerHTML = c.categories.map((cat) => {
    const art = fallbackArt(cat.name);
    const min = cat.services.reduce((a, s) => (s.price_cents < a.price_cents ? s : a), cat.services[0]);
    const meta = `a partir de ${formatBRL(min.price_cents)} · ${formatDuration(min.duration_min)}`;
    return `<a class="menu-row" href="${base}servicos/#${art.slug}"><span class="menu-row__thumb">${thumbs[cat.name] ?? ''}</span><span><span class="menu-row__name">${escapeHtml(cat.name)}</span><br><span class="menu-row__meta">${meta}</span></span><span class="menu-row__arrow" aria-hidden="true">→</span></a>`;
  }).join('');
  const visit = document.querySelector('[data-visit]');
  if (visit) visit.innerHTML = `<h3>Horários</h3>${hoursTable(c.studio)}${addressBlock(c.studio)}<p class="muted small">Horários e endereço de exemplo.</p>`;
  const act = document.querySelector('[data-contact-actions]'); if (act) act.innerHTML = contactActions(c.studio);
  document.querySelector('.hero__actions a.btn')?.setAttribute('href', bookUrl());
});
