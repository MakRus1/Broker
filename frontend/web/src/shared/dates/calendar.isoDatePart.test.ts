import { describe, expect, it, vi } from 'vitest';
import { isoDate, isoDatePart } from './calendar';

describe('Извлечение даты из локальной даты со временем', () => {
  it.each([
    ['2024-02-29T00:00', '2024-02-29'],
    ['2026-03-20T23:59', '2026-03-20'],
    ['0001-01-01T00:00', '0001-01-01'],
    ['2026-03-08T02:30', '2026-03-08'],
    ['2011-12-30T12:00', '2011-12-30'],
  ])('извлекает календарную дату из %s', (value, expected) => {
    expect(isoDatePart(value)).toBe(expected);
  });

  it.each([
    '2026-03-20T25:91',
    '2026-03-20T24:00',
    '2026-03-20T23:60',
    '2026-03-20T9:00',
    '2026-03-20T09:0',
    '2026-03-20',
    '2026-03-20T',
    '2026-03-20 09:00',
    '2026-03-20T09:00:00',
    '2026-03-20T09:00Z',
    '2026-03-20T09:00+03:00',
    '2026-03-20T09:00мусор',
    ' 2026-03-20T09:00',
    '2026-03-20T09:00\n',
    '2025-02-29T09:00',
    '0000-01-01T09:00',
  ])('выдаёт ошибку для некорректного значения %j', (value) => {
    expect(() => isoDatePart(value)).toThrow();
  });

  it('возвращает одну дату в UTC и на Самоа', () => {
    const value = '2011-12-30T12:00';

    try {
      vi.stubEnv('TZ', 'UTC');
      expect(new Date(value).getDate()).toBe(30);
      expect(isoDatePart(value)).toBe('2011-12-30');

      // На Самоа пропустили 30 декабря 2011 года при смене часового пояса.
      vi.stubEnv('TZ', 'Pacific/Apia');
      expect(new Date(value).getDate()).toBe(31);
      expect(isoDatePart(value)).toBe('2011-12-30');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('сохраняет проверку строки без времени в isoDate', () => {
    expect(isoDate('0001-01-01')).toBe('0001-01-01');
    expect(isoDate('2024-02-29')).toBe('2024-02-29');
    expect(() => isoDate('2025-02-29')).toThrow();
    expect(() => isoDate('2024-02-29T00:00')).toThrow();
  });
});
