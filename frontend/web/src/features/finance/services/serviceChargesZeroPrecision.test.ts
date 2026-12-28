import { describe, expect, it } from 'vitest';
import { formatFixed, inputFixed, parseFixed } from './serviceCharges';

describe('Фиксированные значения с нулевой точностью', () => {
  it('принимает целые числа от нуля до максимума включительно', () => {
    expect(parseFixed('42', 0, 42)).toBe(42);
    expect(parseFixed(' \t0042\n', 0, 42)).toBe(42);
    expect(parseFixed('000', 0, 0)).toBe(0);
  });

  it('отклоняет дроби, пустой ввод и числа вне диапазона', () => {
    for (const text of ['', ' \t', '4,2', '4.2', '42,0', '42.', '-1', '43']) {
      expect(parseFixed(text, 0, 42)).toBeUndefined();
    }
  });

  it('выводит целые числа с нужным знаком и сохраняет точность больших значений', () => {
    expect(inputFixed(0, 0)).toBe('0');
    expect(inputFixed(-1234, 0)).toBe('-1234');
    expect(formatFixed(0, 0)).toBe('0');
    expect(formatFixed(1234, 0)).toBe('1\u00a0234');
    expect(formatFixed(-9007199254740993n, 0)).toBe(
      '−9\u00a0007\u00a0199\u00a0254\u00a0740\u00a0993',
    );
  });
});
