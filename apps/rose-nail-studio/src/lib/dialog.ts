// Accessible modal helper over native <dialog>: focus moves in, Tab cycles inside, Esc / backdrop click close, focus returns to the opener.
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => !e.hasAttribute('hidden') && e.offsetParent !== null || e === document.activeElement);
}

export function openDialog(dlg: HTMLDialogElement, opener?: HTMLElement | null): void {
  const returnTo = opener ?? (document.activeElement as HTMLElement | null);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const f = focusables(dlg);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], cur = document.activeElement;
    if (e.shiftKey && (cur === first || cur === dlg)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus(); }
  };
  const onBackdrop = (e: MouseEvent) => { if (e.target === dlg) dlg.close(); };
  dlg.addEventListener('keydown', onKey);
  dlg.addEventListener('click', onBackdrop);
  dlg.addEventListener('close', () => {
    dlg.removeEventListener('keydown', onKey); dlg.removeEventListener('click', onBackdrop);
    document.documentElement.style.removeProperty('overflow');
    if (returnTo && document.contains(returnTo)) returnTo.focus();
  }, { once: true });
  document.documentElement.style.overflow = 'hidden';
  dlg.showModal();
  (dlg.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(dlg)[0] ?? dlg).focus();
}

/** build a ready-to-open dialog from html; removed from the DOM after closing */
export function makeDialog(opts: { title: string; body: string; footer?: string; className?: string; label?: string }): HTMLDialogElement {
  const dlg = document.createElement('dialog');
  dlg.className = 'dlg ' + (opts.className ?? '');
  const id = 'dlg-' + Math.random().toString(36).slice(2, 8);
  dlg.setAttribute('aria-labelledby', id);
  dlg.innerHTML = `<div class="dlg-head"><h2 id="${id}" style="font-size:1.5rem">${opts.title}</h2><button class="dlg-close" type="button" aria-label="Fechar" data-close>&times;</button></div>
    <div class="dlg-body">${opts.body}</div>${opts.footer ? `<div class="dlg-foot">${opts.footer}</div>` : ''}`;
  dlg.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-close]')) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  return dlg;
}
