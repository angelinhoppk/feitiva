import '../styles/tokens.css';
import '../styles/dashboard.css';
import { supabase } from '../lib/supabase';
import { boot, C, toAppError, type Role } from './lib/ctx';
import { h } from './lib/dom';
import { errorBlock } from './lib/ui';
import { parse, type Route } from './router';
import { overviewView } from './views/overview';
import { agendaView } from './views/agenda';
import { clientsView } from './views/clients';
import { servicesView } from './views/services';
import { teamView } from './views/team';
import { contentView } from './views/content';
import { financeView } from './views/finance';
import { reportsView } from './views/reports';

interface Item { path: string; label: string; roles: Role[]; view: (root: HTMLElement, r: Route) => void | Promise<void> }
const ITEMS: Item[] = [
  { path: '/', label: 'Visão geral', roles: ['owner', 'staff'], view: overviewView },
  { path: '/agenda', label: 'Agenda', roles: ['owner', 'staff'], view: agendaView },
  { path: '/clientes', label: 'Clientes', roles: ['owner', 'staff'], view: clientsView },
  { path: '/servicos', label: 'Serviços', roles: ['owner', 'staff'], view: servicesView },
  { path: '/equipe', label: 'Profissionais e horários', roles: ['owner'], view: teamView },
  { path: '/conteudo', label: 'Galeria e conteúdo', roles: ['owner'], view: contentView },
  { path: '/financeiro', label: 'Financeiro', roles: ['owner'], view: financeView },
  { path: '/relatorios', label: 'Relatórios', roles: ['owner'], view: reportsView },
];

const app = document.getElementById('app')!;
async function start() {
  let ctx;
  try { ctx = await boot(); } catch (e) {
    const a = toAppError(e);
    if (a.kind === 'forbidden') { await supabase.auth.signOut(); app.replaceChildren(h('main', { class: 'login' }, h('div', { class: 'login__card' }, errorBlock(a), h('a', { class: 'btn btn--secondary', href: '../' }, 'Voltar ao login')))); return; }
    app.replaceChildren(h('main', { class: 'login' }, h('div', { class: 'login__card' }, errorBlock(a, () => location.reload())))); return;
  }
  if (!ctx) { location.replace('../'); return; }
  document.body.classList.toggle('has-demo', ctx.studio.is_sample);
  const main = h('main', { id: 'main', tabindex: '-1', class: 'main' });
  const nav = h('nav', { class: 'side__nav', 'aria-label': 'Principal' });
  const logout = h('button', { type: 'button', class: 'btn btn--ghost', on: { click: async () => { await supabase.auth.signOut(); location.replace('../'); } } }, 'Sair');
  app.replaceChildren(
    h('a', { class: 'skip', href: '#main', on: { click: (e: Event) => { e.preventDefault(); main.focus(); } } }, 'Ir para o conteúdo'),
    ...(ctx.studio.is_sample ? [h('div', { class: 'demo', role: 'note' }, 'Modo demonstração — dados de exemplo')] : []),
    h('div', { class: 'shell' },
      h('aside', { class: 'side' }, h('div', { class: 'side__brand' }, h('span', { class: 'brand' }, 'rosé'), h('span', { class: 'brand__sub' }, 'NAIL STUDIO')), nav,
        h('div', { class: 'side__user' }, h('span', null, ctx.displayName), h('span', { class: 'muted small' }, ctx.role === 'owner' ? 'Dona' : 'Equipe'), logout)),
      main));
  const render = () => {
    const r = parse(); const item = ITEMS.find((i) => i.path === r.path) ?? ITEMS[0];
    nav.replaceChildren(...ITEMS.filter((i) => i.roles.includes(C().role)).map((i) => h('a', { href: `#${i.path}`, 'aria-current': i.path === item.path ? 'page' : null }, i.label)));
    document.title = `${item.label} · Painel Rosé Nail Studio (conceito)`;
    const head = h('h1', { class: 'main__h' }, item.label); const body = h('div', { class: 'main__body' });
    main.replaceChildren(head, body);
    if (!item.roles.includes(C().role)) { body.replaceChildren(errorBlock({ code: '42501' })); return; }
    void Promise.resolve(item.view(body, r)).catch((e) => body.replaceChildren(errorBlock(e, render)));
    if (!main.dataset.first) main.dataset.first = '1'; else main.focus({ preventScroll: true });
  };
  window.addEventListener('hashchange', render);
  render();
}
void start();
