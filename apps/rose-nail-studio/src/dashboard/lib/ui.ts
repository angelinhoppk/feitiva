import { h, icon, type Child } from './dom';
import { AppError, toAppError, type Status } from './ctx';

export const STATUS: Record<Status, { label: string; glyph: string }> = {
  pending: { label: 'Agendado (aguardando)', glyph: '◷' }, confirmed: { label: 'Confirmado', glyph: '✓' }, arrived: { label: 'Chegou', glyph: '➜' },
  completed: { label: 'Concluído', glyph: '●' }, canceled: { label: 'Cancelado', glyph: '✕' }, no_show: { label: 'Não compareceu', glyph: '⊘' },
};
export const STATUS_ORDER: Status[] = ['pending', 'confirmed', 'arrived', 'completed', 'no_show', 'canceled'];
export const ACTIVE: Status[] = ['pending', 'confirmed', 'arrived'];
/** status = text + glyph + colour, never colour alone */
export const chip = (s: Status) => h('span', { class: `chip st-${s}` }, h('span', { 'aria-hidden': 'true' }, STATUS[s].glyph), ' ', STATUS[s].label);

let seq = 0;
export const uid = (p = 'f') => `${p}${++seq}`;

// ---------------------------------------------------------------- toasts
export function toast(message: string, opts: { action?: { label: string; run: () => void | Promise<void> }; ms?: number; kind?: 'ok' | 'error' } = {}) {
  let box = document.getElementById('toasts');
  if (!box) { box = h('div', { id: 'toasts', class: 'toasts', role: 'status', 'aria-live': 'polite' }); document.body.appendChild(box); }
  const t = h('div', { class: `toast ${opts.kind === 'error' ? 'toast--error' : ''}` }, h('span', null, message));
  const kill = () => t.remove();
  if (opts.action) t.appendChild(h('button', { type: 'button', class: 'btn btn--link', on: { click: async () => { kill(); await opts.action!.run(); } } }, opts.action.label));
  t.appendChild(h('button', { type: 'button', class: 'btn btn--link', 'aria-label': 'Fechar aviso', on: { click: kill } }, icon('x', 14)));
  box.appendChild(t);
  setTimeout(kill, opts.ms ?? (opts.action ? 8000 : 5000));
}
export const errMsg = (e: unknown) => { const a = toAppError(e); return a.kind === 'forbidden' ? 'Você não tem permissão para esta ação.' : a.kind === 'network' ? 'Sem conexão com o servidor. Tente de novo.' : a.kind === 'auth' ? a.message : a.message; };
export const toastError = (e: unknown) => toast(errMsg(e), { kind: 'error', ms: 8000 });

// ---------------------------------------------------------------- dialogs (native <dialog>: modal, inert background, Esc; focus returns to opener)
export interface Panel { close: () => void; el: HTMLDialogElement }
export function openPanel(o: { title: string; kind?: 'modal' | 'drawer'; wide?: boolean; build: (p: Panel) => Child; onClose?: () => void }): Panel {
  const opener = document.activeElement as HTMLElement | null;
  const titleId = uid('t');
  const dlg = h('dialog', { class: `dlg dlg--${o.kind ?? 'modal'} ${o.wide ? 'dlg--wide' : ''}`, 'aria-labelledby': titleId });
  const panel: Panel = { el: dlg, close: () => dlg.close() };
  const head = h('header', { class: 'dlg__head' }, h('h2', { id: titleId }, o.title),
    h('button', { type: 'button', class: 'btn btn--ghost btn--icon', 'aria-label': 'Fechar', on: { click: () => dlg.close() } }, icon('x')));
  const body = h('div', { class: 'dlg__body' }, o.build(panel));
  dlg.append(head, body);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); if (opener?.isConnected) opener.focus(); o.onClose?.(); });
  dlg.addEventListener('keydown', (e) => {                       // belt and braces focus trap
    if (e.key !== 'Tab') return;
    const f = [...dlg.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  document.body.appendChild(dlg);
  dlg.showModal();
  (dlg.querySelector<HTMLElement>('[autofocus]') ?? head.querySelector<HTMLElement>('button'))?.focus();
  return panel;
}

export function confirmDialog(o: { title: string; message: string; confirm: string; danger?: boolean; reason?: { label: string; required?: boolean } }): Promise<{ reason: string } | null> {
  return new Promise((resolve) => {
    let result: { reason: string } | null = null;
    openPanel({ title: o.title, build: (p) => {
      const rid = uid('r'); const ta = o.reason ? h('textarea', { id: rid, rows: 2, maxlength: 200 }) as HTMLTextAreaElement : null;
      const err = h('p', { class: 'field__err', role: 'alert' });
      const ok = h('button', { type: 'button', class: `btn ${o.danger ? 'btn--danger' : 'btn--primary'}`, on: { click: () => {
        if (ta && o.reason?.required && ta.value.trim().length < 3) { err.textContent = 'Informe o motivo (mínimo 3 caracteres).'; ta.focus(); return; }
        result = { reason: ta?.value.trim() ?? '' }; p.close(); } } }, o.confirm);
      return [h('p', null, o.message), ta && h('div', { class: 'field' }, h('label', { for: rid }, o.reason!.label), ta, err),
        h('div', { class: 'dlg__actions' }, h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => p.close() } }, 'Voltar'), ok)];
    }, onClose: () => resolve(result) });
  });
}

// ---------------------------------------------------------------- blocks
export const banner = (kind: 'warn' | 'error' | 'info' | 'ok', ...kids: Child[]) =>
  h('div', { class: `banner banner--${kind}`, role: kind === 'error' || kind === 'warn' ? 'alert' : 'status' }, kind === 'warn' || kind === 'error' ? icon('warn') : null, h('div', null, kids));
export const empty = (title: string, text?: string, action?: Child) => h('div', { class: 'empty' }, h('p', { class: 'empty__t' }, title), text && h('p', null, text), action);
export const skeleton = (rows = 4) => h('div', { class: 'skel', 'aria-busy': 'true', 'aria-live': 'polite' }, h('span', { class: 'sr' }, 'Carregando…'), ...Array.from({ length: rows }, () => h('div', { class: 'skel__row' })));
export function errorBlock(e: unknown, retry?: () => void) {
  const a = toAppError(e);
  if (a.kind === 'forbidden') return h('div', { class: 'empty', role: 'alert' }, h('p', { class: 'empty__t' }, 'Você não tem acesso a esta área.'), h('p', null, 'Se isso parece errado, fale com a dona do estúdio.'));
  return h('div', { class: 'empty', role: 'alert' }, h('p', { class: 'empty__t' }, a.kind === 'network' ? 'Não deu pra falar com o servidor.' : 'Não deu pra carregar.'),
    h('p', null, a.kind === 'network' ? 'Confira a conexão e tente de novo.' : a.message), retry && h('button', { type: 'button', class: 'btn btn--primary', on: { click: retry } }, 'Tentar de novo'));
}
/** skeleton -> content, or error block with retry */
export async function load(root: HTMLElement, fn: () => Promise<Node>) {
  root.replaceChildren(skeleton());
  try { const n = await fn(); root.replaceChildren(n); } catch (e) {
    if (toAppError(e).kind === 'auth') { location.href = '../?expirou=1'; return; }
    root.replaceChildren(errorBlock(e, () => load(root, fn)));
  }
}

// ---------------------------------------------------------------- forms
export function field(label: string, control: HTMLElement, hint?: string): HTMLElement {
  const id = control.id || (control.id = uid('i'));
  const hid = uid('h'); const eid = uid('e');
  const err = h('p', { class: 'field__err', id: eid });
  if (hint) { const hp = h('p', { class: 'field__hint', id: hid }, hint); control.setAttribute('aria-describedby', `${hid} ${eid}`); const w = h('div', { class: 'field' }, h('label', { for: id }, label), control, hp, err); return w; }
  control.setAttribute('aria-describedby', eid);
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, err);
}
export function setFieldError(wrap: HTMLElement | null, text: string) {
  const err = wrap?.querySelector<HTMLElement>('.field__err'); if (!err) return;
  err.textContent = text; const c = wrap!.querySelector<HTMLElement>('input,select,textarea'); c?.setAttribute('aria-invalid', text ? 'true' : 'false');
}
export const select = (opts: { value: string; label: string }[], value = '', props: Record<string, unknown> = {}) =>
  h('select', props, opts.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
export const btn = (label: Child, run: (b: HTMLButtonElement) => void | Promise<void>, cls = 'btn--secondary', extra: Record<string, unknown> = {}) => {
  const b = h('button', { type: 'button', class: `btn ${cls}`, ...extra }) as HTMLButtonElement;
  b.append(...[label].flat().map((x) => (typeof x === 'object' ? (x as Node) : document.createTextNode(String(x)))));
  b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true; try { await run(b); } finally { b.disabled = false; } });
  return b;
};
/** run an async mutation with busy state + friendly error toast */
export async function guarded<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try { return await fn(); } catch (e) { toastError(e); return undefined; }
}
export { AppError };
