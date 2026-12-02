import { describe, expect, it } from 'vitest';
import { centsToInput, hhmm, mondayOf, parseBRL, parseRange, toMin, weekdayOf, zonedToUtc, minutesOfDay } from '../../src/dashboard/lib/time';
import { validateUpload } from '../../src/dashboard/lib/upload';

describe('studio-timezone math', () => {
  it('zonedToUtc: Sao Paulo is UTC-3 (no DST), 23:30 local is next day in UTC', () => {
    expect(zonedToUtc('2026-12-03', '09:00', 'America/Sao_Paulo').toISOString()).toBe('2026-12-03T12:00:00.000Z');
    expect(zonedToUtc('2026-12-03', '23:30', 'America/Sao_Paulo').toISOString()).toBe('2026-12-04T02:30:00.000Z');
    expect(zonedToUtc('2026-01-31', '00:00', 'UTC').toISOString()).toBe('2026-01-31T00:00:00.000Z');
  });
  it('zonedToUtc honours DST in zones that have it', () => {
    expect(zonedToUtc('2026-07-01', '12:00', 'America/New_York').toISOString()).toBe('2026-07-01T16:00:00.000Z');
    expect(zonedToUtc('2026-01-15', '12:00', 'America/New_York').toISOString()).toBe('2026-01-15T17:00:00.000Z');
  });
  it('minutesOfDay reads the studio clock, not the machine clock', () => {
    expect(minutesOfDay('2026-12-04T02:30:00Z', 'America/Sao_Paulo')).toBe(23 * 60 + 30);
  });
  it('weeks start on Monday; month boundary', () => {
    expect(mondayOf('2026-12-06')).toBe('2026-11-30');   // Sunday belongs to the week that started Monday 30/11
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
    expect(weekdayOf('2026-12-01')).toBe(2);
  });
  it('time helpers', () => { expect(hhmm(65)).toBe('01:05'); expect(toMin('09:30:00')).toBe(570); });
  it('parseRange reads postgres tstzrange text', () => {
    const [a, b] = parseRange('["2026-12-03 15:00:00+00","2026-12-03 16:00:00+00")');
    expect(a.toISOString()).toBe('2026-12-03T15:00:00.000Z'); expect(b.toISOString()).toBe('2026-12-03T16:00:00.000Z');
  });
});

describe('money input', () => {
  it('parses BRL the way people type it', () => {
    expect(parseBRL('80')).toBe(8000); expect(parseBRL('R$ 80,5')).toBe(8050); expect(parseBRL('1.234,56')).toBe(123456);
    expect(parseBRL('')).toBeNull(); expect(parseBRL('abc')).toBeNull(); expect(parseBRL('1,234')).toBeNull(); expect(parseBRL('-5')).toBeNull();
  });
  it('round trips', () => { expect(centsToInput(8050)).toBe('80,50'); expect(parseBRL(centsToInput(123456))).toBe(123456); });
});

describe('gallery upload validation', () => {
  const ok = { type: 'image/webp', size: 1000 };
  it('accepts jpeg/png/webp up to 5 MB with alt text', () => { expect(validateUpload(ok, 'Unhas amendoadas')).toEqual({}); });
  it('rejects missing file, wrong type, empty, too big', () => {
    expect(validateUpload(undefined, 'Unhas amendoadas').file).toMatch(/Escolha/);
    expect(validateUpload({ type: 'application/pdf', size: 10 }, 'Unhas amendoadas').file).toMatch(/Formato/);
    expect(validateUpload({ type: 'image/svg+xml', size: 10 }, 'Unhas amendoadas').file).toMatch(/Formato/);
    expect(validateUpload({ type: 'image/png', size: 0 }, 'Unhas amendoadas').file).toMatch(/vazio/);
    expect(validateUpload({ type: 'image/png', size: 5 * 1024 * 1024 + 1 }, 'Unhas amendoadas').file).toMatch(/5 MB/);
    expect(validateUpload({ type: 'image/png', size: 5 * 1024 * 1024 }, 'Unhas amendoadas').file).toBeUndefined();
  });
  it('requires 5-200 chars of alt text', () => {
    expect(validateUpload(ok, '  abc ').alt).toMatch(/5 caracteres/); expect(validateUpload(ok, 'x'.repeat(201)).alt).toMatch(/200/);
  });
});
