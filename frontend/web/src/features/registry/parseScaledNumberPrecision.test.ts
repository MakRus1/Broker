import { describe, expect, it } from 'vitest';
import { parseScaledNumber } from './registryFilters';

describe('точность числового фильтра', () => {
  it('отклоняет некорректную точность для непустого числа без исключений', () => {
    for (const scale of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, -Infinity, NaN]) {
      expect(parseScaledNumber('1', scale)).toBeUndefined();
    }
  });

  it('сохраняет разбор допустимых чисел и отклоняет лишние знаки и переполнение', () => {
    expect(parseScaledNumber('-7', 0)).toBe(-7);
    expect(parseScaledNumber('1 234,5', 2)).toBe(123450);
    expect(parseScaledNumber(' - 0.125 ', 3)).toBe(-125);
    expect(parseScaledNumber('1,234', 2)).toBeUndefined();
    expect(parseScaledNumber('9007199254740992', 0)).toBeUndefined();
    expect(parseScaledNumber('9007199254740991', 0)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('обрабатывает очень большую допустимую точность без выделения большой строки', () => {
    expect(parseScaledNumber('1', Number.MAX_SAFE_INTEGER)).toBeUndefined();
    expect(parseScaledNumber('0', Number.MAX_SAFE_INTEGER)).toBe(0);
    expect(parseScaledNumber('-0', Number.MAX_SAFE_INTEGER)).toBe(-0);
  });
});
