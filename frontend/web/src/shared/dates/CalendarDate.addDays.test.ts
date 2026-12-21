import { expect, it, vi } from 'vitest';
import { CalendarDate } from './CalendarDate';
import * as dateText from './dateText';

it('сдвигает дату без повторного разбора и сохраняет представления', () => {
  const original = CalendarDate.fromISO('2024-02-28');
  const parse = vi.spyOn(dateText, 'parseDateInput');
  try {
    const result = original.addDays(1);
    expect(parse).not.toHaveBeenCalled();
    expect(result).not.toBe(original);
    expect(original.toString()).toBe('2024-02-28');
    expect(result.toString()).toBe('2024-02-29');
    expect(result.toIso()).toBe('2024-02-29');
    expect(result.toDisplayString()).toBe('29.02.2024');
    expect(JSON.stringify({ result })).toBe('{"result":"2024-02-29"}');
  } finally {
    parse.mockRestore();
  }
});

it.each([
  ['2024-02-29', 1, '2024-03-01'],
  ['2024-03-01', -1, '2024-02-29'],
  ['2023-12-31', 1, '2024-01-01'],
  ['2024-01-01', -1, '2023-12-31'],
  ['0001-01-01', 0, '0001-01-01'],
  ['0099-12-31', 1, '0100-01-01'],
  ['0100-01-01', -1, '0099-12-31'],
  ['9999-12-31', 0, '9999-12-31'],
])('сдвигает %s на %i дней', (input, days, expected) => {
  expect(CalendarDate.fromISO(input).addDays(days).toString()).toBe(expected);
});

it('сравнивает прежний путь разбора на границах месяцев всех лет', () => {
  for (let year = 1; year <= 9999; year++) {
    for (let month = 1; month <= 12; month++) {
      const input = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
      const date = CalendarDate.fromISO(input);
      for (const days of [-1, 0, 27, 28, 29, 30, 31]) {
        const value = new Date(0);
        value.setUTCFullYear(year, month - 1, 1);
        value.setUTCDate(value.getUTCDate() + days);
        const expected = `${String(value.getUTCFullYear()).padStart(4, '0')}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(expected) ||
          dateText.parseDateInput(expected) === undefined
        ) {
          expect(() => date.addDays(days)).toThrow('Некорректная календарная дата');
        } else if (date.addDays(days).toString() !== expected) {
          throw new Error(`${input} + ${days}: ${expected}`);
        }
      }
    }
  }
}, 30000);

it('сохраняет ошибку прежнего пути разбора при переходе к нулевому году', () => {
  expect(dateText.parseDateInput('0000-12-31')).toBeUndefined();
  expect(() => CalendarDate.fromISO('0000-12-31')).toThrow('Некорректная календарная дата');
  expect(() => CalendarDate.fromISO('0001-01-01').addDays(-1)).toThrow(
    'Некорректная календарная дата',
  );
});

it.each([
  ['0001-01-01', -1],
  ['9999-12-31', 1],
  ['2024-01-01', Number.MAX_SAFE_INTEGER],
  ['2024-01-01', -Number.MAX_SAFE_INTEGER],
])('отклоняет выход даты %s за допустимый диапазон', (input, days) => {
  expect(() => CalendarDate.fromISO(input).addDays(days)).toThrow('Некорректная календарная дата');
});

it.each([NaN, Infinity, -Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1])(
  'отклоняет недопустимое количество дней %s',
  (days) => {
    expect(() => CalendarDate.fromISO('2024-01-01').addDays(days)).toThrow(
      'Некорректное количество дней',
    );
  },
);
