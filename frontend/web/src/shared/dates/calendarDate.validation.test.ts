import { describe, expect, it } from 'vitest';
import { calendarDate, isoDate, isoDatePart } from './calendar';

describe('Отображение календарной даты', () => {
  it.each([
    '2026-04-31',
    '2026-00-01',
    '2026-13-01',
    '2026-01-00',
    '2026-01-32',
    '2025-02-29',
    '1900-02-29',
    '0000-01-01',
    '2026-4-01',
  ])('показывает прочерк для некорректной даты %s', (value) => {
    expect(calendarDate(value)).toBe('—');
  });

  it.each([
    ['2024-02-29', '29.02.2024'],
    ['2000-02-29', '29.02.2000'],
    ['0001-01-02', '02.01.0001'],
    ['2026-04-30', '30.04.2026'],
  ])('форматирует корректную дату %s', (value, expected) => {
    expect(calendarDate(value)).toBe(expected);
  });

  it('показывает прочерк для отсутствующей даты', () => {
    expect(calendarDate('')).toBe('—');
    expect(calendarDate(undefined)).toBe('—');
  });

  it('сохраняет строгую проверку функций ISO', () => {
    expect(isoDate('2024-02-29')).toBe('2024-02-29');
    expect(isoDatePart('2024-02-29T12:30')).toBe('2024-02-29');
    expect(() => isoDate('2026-04-31')).toThrow();
    expect(() => isoDatePart('2026-04-31T12:30')).toThrow();
  });
});
