// Tiny hyperscript helper. Text goes in through textContent only (never innerHTML), so stored data cannot inject markup.
export type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string; on?: Record<string, EventListener> };

const PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'required', 'open', 'multiple', 'readOnly']);
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'on') for (const [ev, fn] of Object.entries(v as Record<string, EventListener>)) el.addEventListener(ev, fn);
    else if (k === 'style' && typeof v === 'object') for (const [sk, sv] of Object.entries(v as Record<string, string>)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else (el.style as any)[sk] = sv; }
    else if (PROPS.has(k)) (el as any)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, kids);
  return el;
}
export function append(el: Node, kids: Child[]) {
  for (const k of kids.flat(Infinity as 1) as Child[]) {
    if (k === null || k === undefined || k === false) continue;
    el.appendChild(typeof k === 'object' ? (k as Node) : document.createTextNode(String(k)));
  }
}
export const frag = (...kids: Child[]) => { const f = document.createDocumentFragment(); append(f, kids); return f; };
export const clear = (el: Element) => el.replaceChildren();

const SVG = 'http://www.w3.org/2000/svg';
const PATHS: Record<string, string> = {
  lock: 'M6 10V8a6 6 0 1 1 12 0v2h1v11H5V10zm2 0h8V8a4 4 0 0 0-8 0z',
  plus: 'M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7z',
  chevL: 'M15 5l-7 7 7 7 1.4-1.4L10.8 12l5.6-5.6z', chevR: 'M9 5l7 7-7 7-1.4-1.4 5.6-5.6-5.6-5.6z',
  x: 'M5.6 4.2L12 10.6l6.4-6.4 1.4 1.4-6.4 6.4 6.4 6.4-1.4 1.4-6.4-6.4-6.4 6.4-1.4-1.4 6.4-6.4-6.4-6.4z',
  warn: 'M12 3l10 18H2zm-1 7v5h2v-5zm0 6v2h2v-2z', up: 'M12 5l7 8-1.5 1.3L13 9.6V20h-2V9.6l-4.5 4.7L5 13z', down: 'M12 19l-7-8 1.5-1.3L11 14.4V4h2v10.4l4.5-4.7L19 11z',
};
export function icon(name: keyof typeof PATHS | string, size = 18): SVGElement {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size));
  s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false'); s.setAttribute('class', 'ico');
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', PATHS[name] ?? ''); p.setAttribute('fill', 'currentColor'); s.appendChild(p);
  return s;
}
