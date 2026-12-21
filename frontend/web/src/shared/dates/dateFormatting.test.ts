import { describe, expect, it } from 'vitest';
import { CalendarDate } from './CalendarDate';
import { displayDateInput, maskDateInput, parseDateInput } from './dateText';

describe('Согласованное представление календарных дат', () => {
  it.each([
    ['0001-01-02', '02.01.0001'],
    ['0099-02-03', '03.02.0099'],
    ['2000-02-29', '29.02.2000'],
    ['9999-12-31', '31.12.9999'],
  ])('сохраняет ширину частей даты %s', (iso, display) => {
    const date = CalendarDate.fromISO(iso);
    expect(date.toString()).toBe(iso);
    expect(date.toDisplayString()).toBe(display);
    expect(parseDateInput(display)).toBe(iso);
    expect(parseDateInput(display.replaceAll('.', ''))).toBe(iso);
    expect(displayDateInput(iso)).toBe(display);
    expect(parseDateInput(`${display} 09:05`, true)).toBe(`${iso}T09:05`);
  });

  it('сохраняет обработку пустых и ошибочных значений и маски', () => {
    expect(parseDateInput('  ')).toBe('');
    expect(parseDateInput('29.02.1900')).toBeUndefined();
    expect(parseDateInput('01.01.0000')).toBeUndefined();
    expect(parseDateInput('01.01.0001 24:00', true)).toBeUndefined();
    expect(maskDateInput('01010001', 8)).toEqual({ text: '01.01.0001', cursor: 10 });
    expect(maskDateInput('01.1.0001', 4, false, true)).toEqual({
      text: '01.1.0001',
      cursor: 4,
    });
  });
});
