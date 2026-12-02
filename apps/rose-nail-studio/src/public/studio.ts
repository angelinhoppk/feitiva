import { withCatalog, hoursTable, addressBlock, contactActions } from './site';
import { escapeHtml } from '../lib/format';

const clean = (n: string) => n.replace(/\s*\(exemplo\)/i, '');
const team = document.querySelector<HTMLElement>('[data-team]')!;
withCatalog(team, (c) => {
  document.querySelector('[data-visit]')!.innerHTML = `${hoursTable(c.studio)}${addressBlock(c.studio)}${c.studio.area && !/definir|exemplo/i.test(c.studio.area) ? `<p><b>Região:</b> ${escapeHtml(c.studio.area)}</p>` : ''}`;
  document.querySelector('[data-contact-actions]')!.innerHTML = contactActions(c.studio);
  team.innerHTML = c.professionals.map((p) => { const n = clean(p.name); return `<li><span class="avatar" aria-hidden="true">${escapeHtml(n.trim()[0] ?? '')}</span><span><b>${escapeHtml(n)}</b>${p.bio ? `<br><span class="muted small">${escapeHtml(p.bio)}</span>` : ''}</span></li>`; }).join('') || '<li class="muted">Equipe a definir.</li>';
});
