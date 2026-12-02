let region: HTMLElement | null = null;
/** polite status message; optional action (e.g. Desfazer) */
export function toast(message: string, opts: { action?: { label: string; run: () => void }; ms?: number } = {}): void {
  if (!region) {
    region = document.createElement('div'); region.className = 'toast-region'; region.setAttribute('role', 'status'); region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  const t = document.createElement('div'); t.className = 'toast';
  const span = document.createElement('span'); span.textContent = message; t.append(span);
  if (opts.action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = opts.action.label; b.onclick = () => { opts.action!.run(); t.remove(); }; t.append(b); }
  region.append(t);
  setTimeout(() => t.remove(), opts.ms ?? 6000);
}
