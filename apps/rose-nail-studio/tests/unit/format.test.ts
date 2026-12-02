import { describe, it, expect } from 'vitest';
import { formatBRL, formatPrice, formatDuration, formatTime, formatDate, localDateKey, addDays, maskPhone, phoneDigits, isValidBRPhone, whatsappUrl, formatShortDay } from '../../src/lib/format';

describe('format', () => {
  it('BRL', () => { expect(formatBRL(5000)).toBe('R$ 50'); expect(formatBRL(4550)).toBe('R$ 45,50'); expect(formatPrice(14000, true)).toBe('a partir de R$ 140'); });
  it('duration', () => { expect(formatDuration(45)).toBe('45 min'); expect(formatDuration(105)).toBe('1h45'); expect(formatDuration(60)).toBe('1h'); });
  it('time zone: 23:30 local is the next day in UTC', () => {
    const i = '2026-12-04T02:30:00Z';
    expect(formatTime(i)).toBe('23:30'); expect(formatDate(i)).toBe('03/12/2026'); expect(localDateKey(i)).toBe('2026-12-03');
    expect(formatShortDay(i)).toBe('qui 3');
  });
  it('calendar arithmetic across month/year', () => { expect(addDays('2026-01-31', 1)).toBe('2026-02-01'); expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); });
  it('phone mask and validation', () => {
    expect(maskPhone('11912345678')).toBe('(11) 91234-5678'); expect(maskPhone('1134567890')).toBe('(11) 3456-7890'); expect(maskPhone('1')).toBe('(1');
    expect(phoneDigits('+55 (11) 91234-5678')).toBe('11912345678'); expect(isValidBRPhone('(11) 91234-5678')).toBe(true); expect(isValidBRPhone('123')).toBe(false);
  });
  it('whatsapp link is prefilled and null without a number', () => {
    expect(whatsappUrl('(11) 91234-5678', 'Olá! Vim pelo site')).toBe('https://wa.me/5511912345678?text=Ol%C3%A1!%20Vim%20pelo%20site');
    expect(whatsappUrl(null, 'x')).toBeNull();
  });
});
