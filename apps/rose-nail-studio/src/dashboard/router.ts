export interface Route { path: string; q: URLSearchParams }
export const parse = (hash = location.hash): Route => {
  const [p, qs] = hash.replace(/^#/, '').split('?');
  return { path: (p || '/').replace(/\/+$/, '') || '/', q: new URLSearchParams(qs ?? '') };
};
export const go = (hash: string) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
