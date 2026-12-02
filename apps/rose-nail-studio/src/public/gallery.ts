import './site';
import { fullGallery, photos, imgTag, src, srcset, type Photo } from '../lib/photos';
import { openDialog, makeDialog } from '../lib/dialog';
import { escapeHtml } from '../lib/format';

const grid = document.querySelector<HTMLElement>('[data-grid]')!;
const filters = document.querySelector<HTMLElement>('[data-filters]')!;
const count = document.querySelector<HTMLElement>('[data-count]')!;
const all = fullGallery.map((id) => photos[id]);
const cats = [...new Set(all.map((p) => p.cat))];
let current = 'Todas';
const bars = ['var(--rose-claro)', 'var(--mostarda)', 'var(--salvia)', 'var(--ceu)'];

function visible(): Photo[] { return current === 'Todas' ? all : all.filter((p) => p.cat === current); }
function render(): void {
  const list = visible();
  grid.innerHTML = list.map((p, i) => `<li><button class="shot" type="button" data-n="${p.n}" style="--bar:${bars[i % 4]}" aria-label="Ampliar: ${escapeHtml(p.alt)}"><span class="shot__img">${imgTag(p.n, { sizes: '(min-width: 1024px) 25vw, (min-width: 700px) 33vw, 50vw' })}</span><span class="shot__cap">${escapeHtml(p.cat)} · ${escapeHtml(p.caption)}</span></button></li>`).join('');
  count.textContent = `${list.length} ${list.length === 1 ? 'foto' : 'fotos'}${current === 'Todas' ? '' : ` em ${current}`}.`;
}
// filters only because there are 3 categories that help finding a style
if (cats.length >= 2) {
  filters.innerHTML = ['Todas', ...cats].map((c) => `<button class="chip" type="button" aria-pressed="${c === current}" data-cat="${c}">${c}</button>`).join('');
  filters.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-cat]'); if (!b) return;
    current = b.dataset.cat!; filters.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); render();
  });
}
render();

document.querySelector('[data-credits]')!.innerHTML = [...new Set([...fullGallery, '13', '14', '03', '18'])].map((id) => photos[id]).map((p) =>
  `<li><img src="${src(p, 480)}" width="64" height="64" alt="" loading="lazy" decoding="async"><span>Foto ${p.n}: ${escapeHtml(p.alt)}. Crédito: ${escapeHtml(p.credit)} · <a href="${p.url}" rel="noopener">${p.source}</a></span></li>`).join('');

/* lightbox: arrows move, Esc closes, focus returns to the thumbnail */
function lightbox(startN: string, opener: HTMLElement): void {
  const list = visible(); let i = Math.max(0, list.findIndex((p) => p.n === startN));
  const dlg = makeDialog({ title: 'Galeria', className: 'lb', body: '<div class="lb__img"></div><p class="small" data-lb-cap style="margin-top:var(--s-3)"></p>',
    footer: '<button class="btn btn-secondary" type="button" data-prev>Anterior</button><span class="small" data-lb-count aria-live="polite" style="align-self:center"></span><button class="btn btn-secondary" type="button" data-next data-autofocus>Próxima</button>' });
  const show = () => {
    const p = list[i];
    dlg.querySelector('.lb__img')!.innerHTML = `<img src="${src(p, 1200)}" srcset="${srcset(p)}" sizes="min(960px, 100vw)" width="${p.w}" height="${p.h}" alt="${escapeHtml(p.alt)}">`;
    dlg.querySelector('[data-lb-cap]')!.innerHTML = `${escapeHtml(p.cat)} · ${escapeHtml(p.caption)}. Foto: ${escapeHtml(p.credit)} (${p.source}). Exemplo.`;
    dlg.querySelector('[data-lb-count]')!.textContent = `${i + 1} de ${list.length}`;
  };
  const go = (d: number) => { i = (i + d + list.length) % list.length; show(); };
  dlg.addEventListener('click', (e) => { const t = e.target as HTMLElement; if (t.closest('[data-prev]')) go(-1); if (t.closest('[data-next]')) go(1); });
  dlg.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); } if (e.key === 'ArrowRight') { e.preventDefault(); go(1); } });
  show(); openDialog(dlg, opener);
}
grid.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-n]'); if (b) lightbox(b.dataset.n!, b); });
if (/^#\d\d$/.test(location.hash) && photos[location.hash.slice(1)]) { const b = grid.querySelector<HTMLButtonElement>(`[data-n="${location.hash.slice(1)}"]`); if (b) lightbox(b.dataset.n!, b); }
