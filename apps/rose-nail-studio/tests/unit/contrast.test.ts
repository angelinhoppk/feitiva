import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
const tok = (n: string) => css.match(new RegExp(`--${n}:\\s*(#[0-9A-Fa-f]{6})`))![1];
const lin = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const L = (h: string) => { const n = parseInt(h.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
const ratio = (a: string, b: string) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [text, background, minimum]: approved pairs of identity v3 (public site) + dashboard-only blocks (large-text-only pairs are not listed)
const pairs: [string, string, number][] = [
  ['cafe', 'leite', 4.5], ['cafe-2', 'leite', 4.5], ['rose', 'leite', 4.5], ['branco', 'rose', 4.5], ['leite', 'rose', 4.5], ['branco', 'rose-escuro', 4.5],
  ['cafe', 'blush', 4.5], ['cafe-2', 'blush', 4.5], ['rose', 'blush', 4.5], ['leite', 'cafe', 4.5], ['areia', 'cafe', 4.5],
  ['cafe', 'areia', 4.5], ['cafe-2', 'areia', 4.5], ['rose', 'areia', 4.5], ['cafe', 'rose-claro', 4.5], ['rose', 'rose-claro', 4.5],
  ['cafe', 'nude', 4.5], ['cafe-2', 'nude', 4.5], ['rose', 'nude', 4.5], ['nude', 'rose', 4.5], ['nude', 'vinho', 4.5], ['areia', 'vinho', 4.5],
  // dashboard only
  ['leite', 'petroleo', 4.5], ['leite', 'cacau', 4.5], ['cafe', 'mostarda', 4.5],
  ...['pending', 'confirmed', 'arrived', 'completed', 'canceled', 'no_show'].flatMap((s): [string, string, number][] => [[`st-${s}`, 'leite', 4.5], [`st-${s}`, `st-${s}-bg`, 4.5]]),
];
describe('token contrast (WCAG AA)', () => {
  for (const [fg, bg, min] of pairs) it(`${fg} on ${bg} >= ${min}`, () => expect(ratio(tok(fg), tok(bg))).toBeGreaterThanOrEqual(min));
});
