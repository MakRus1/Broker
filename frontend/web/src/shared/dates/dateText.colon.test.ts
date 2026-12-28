import { describe, expect, it } from 'vitest';
import { maskDateInput, parseDateInput } from './dateText';

describe('Двоеточие при вводе даты', () => {
  it.each([
    ['25:102026', 3],
    [':25102026', 0],
    ['25102026:', 9],
    ['25.10.2026:', 2],
  ] as const)('сохраняет ошибочный ввод %s и курсор', (raw, cursor) => {
    for (const deleting of [false, true]) {
      const masked = maskDateInput(raw, cursor, false, deleting);
      expect(masked).toEqual({ text: raw, cursor });
      expect(parseDateInput(masked.text)).toBeUndefined();
    }
  });

  it('сохраняет цифровой ввод и вставку ISO в обоих режимах', () => {
    const date = maskDateInput('25102026', 8);
    expect(date).toEqual({ text: '25.10.2026', cursor: 10 });
    expect(parseDateInput(date.text)).toBe('2026-10-25');
    expect(maskDateInput('2026-10-25', 10)).toEqual({ text: '25.10.2026', cursor: 10 });

    const dateTime = maskDateInput('251020260915', 12, true);
    expect(dateTime).toEqual({ text: '25.10.2026 09:15', cursor: 16 });
    expect(parseDateInput(dateTime.text, true)).toBe('2026-10-25T09:15');
    expect(maskDateInput('2026-10-25T09:15', 16, true)).toEqual({
      text: '25.10.2026 09:15',
      cursor: 16,
    });
    expect(maskDateInput('25.10.2026 09:15', 13, true)).toEqual({
      text: '25.10.2026 09:15',
      cursor: 14,
    });
  });
});
