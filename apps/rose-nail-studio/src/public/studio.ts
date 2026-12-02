import { withCatalog, hoursTable, addressBlock, contactActions } from './site';
import { escapeHtml } from '../lib/format';

const team = document.querySelector<HTMLElement>('[data-team]')!;
withCatalog(team, (c) => {
  document.querySelector('[data-visit]')!.innerHTML = `${hoursTable(c.studio)}${addressBlock(c.studio)}${c.studio.area ? `<p><b>Região:</b> ${escapeHtml(c.studio.area)}</p>` : ''}<p class="muted small">Horários e endereço de exemplo.</p>`;
  document.querySelector('[data-contact-actions]')!.innerHTML = contactActions(c.studio);
  team.innerHTML = c.professionals.map((p) => `<li><span class="avatar" aria-hidden="true">${escapeHtml(p.name.trim()[0] ?? '')}</span><span><b>${escapeHtml(p.name)}</b><br><span class="muted small">${escapeHtml(p.bio ?? '')}</span></span></li>`).join('') || '<li class="muted">Equipe a definir.</li>';
});
