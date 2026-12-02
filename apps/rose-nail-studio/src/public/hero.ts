// Full-screen hero: opening pull-back (face -> face + nails) and nail detail toggle.
// Ported from the approved prototype (rose-nail-studio-hero-hd.html); kept small on purpose.
import '../styles/hero.css';

type Detail = 'false' | 'left' | 'right';
const LABEL: Record<Detail, string> = { false: 'Ver as unhas', left: 'Ver outra mão', right: 'Ver retrato' };
const NEXT: Record<Detail, Detail> = { false: 'left', left: 'right', right: 'false' };
const DURATION = 2350;

export function initHero(root: HTMLElement): void {
  const stage = root.querySelector<HTMLElement>('[data-hero-stage]')!;
  const photo = root.querySelector<HTMLImageElement>('[data-hero-photo]')!;
  const sign = root.querySelector<HTMLElement>('[data-hero-sign]')!;
  const play = root.querySelector<HTMLButtonElement>('[data-hero-play]')!;
  const detail = root.querySelector<HTMLButtonElement>('[data-hero-detail]')!;
  const auto = root.querySelector<HTMLInputElement>('[data-hero-auto]')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let sequence: Animation[] = [];

  const stored = (value?: string): string | null => {
    try { if (value) localStorage.setItem('rose-motion', value); return localStorage.getItem('rose-motion'); } catch { return null; }
  };
  const stop = () => { sequence.forEach((a) => a.cancel()); sequence = []; };
  // Zoom no further than the source pixels allow (keeps the close-up sharp on any screen).
  const zoomLimit = () => Math.max(1.2, Math.min(2.65, (1.85 * photo.naturalWidth) / Math.max(1, photo.offsetWidth)));

  function setDetail(mode: Detail) {
    photo.style.setProperty('--detail-zoom', String(zoomLimit()));
    stage.dataset.detail = mode;
    detail.textContent = LABEL[mode];
  }

  function opening() {
    stop();
    const wasInDetail = stage.dataset.detail !== 'false';
    setDetail('false');
    if (motion.matches) return;
    if (wasInDetail) photo.getAnimations().forEach((a) => a.cancel());
    const eyeY = photo.offsetTop + photo.offsetHeight * 0.19;
    const zoom = zoomLimit();
    const desired = stage.clientHeight * 0.34 - eyeY;
    const maximum = photo.offsetHeight * 0.19 * (zoom - 1) - photo.offsetTop;
    const close = `translateY(${Math.min(desired, Math.max(0, maximum))}px) scale(${zoom})`;
    sequence = [
      photo.animate([
        { transformOrigin: '50% 19%', transform: close, offset: 0, easing: 'cubic-bezier(.42, 0, .35, 1)' },
        { transformOrigin: '50% 19%', transform: 'translateY(0) scale(1)', offset: 1 },
      ], { duration: DURATION }),
      sign.animate([
        { opacity: 0, transform: 'translateY(22px)', offset: 0 },
        { opacity: 0, transform: 'translateY(22px)', offset: 0.68, easing: 'ease-out' },
        { opacity: 1, transform: 'translateY(0)', offset: 1 },
      ], { duration: DURATION }),
    ];
  }

  auto.checked = !motion.matches && stored() !== 'off';
  auto.addEventListener('change', () => { stored(auto.checked ? 'on' : 'off'); if (auto.checked) opening(); else stop(); });
  play.addEventListener('click', opening);
  detail.addEventListener('click', () => { stop(); setDetail(NEXT[stage.dataset.detail as Detail] ?? 'left'); });
  motion.addEventListener('change', () => { if (motion.matches) { auto.checked = false; stop(); } });
  if (auto.checked) {
    photo.decode().then(() => { if (auto.checked && !sequence.length && stage.dataset.detail === 'false') opening(); }).catch(() => {});
  }
}
