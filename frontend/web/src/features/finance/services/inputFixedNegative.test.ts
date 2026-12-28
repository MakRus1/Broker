import { describe, expect, it } from 'vitest';
import { inputFixed, parseFixed } from './serviceCharges';

describe('Ввод фиксированных значений', () => {
  it('ставит минус перед целой частью и сохраняет модуль при обратном чтении', () => {
    const cases = [
      { value: -1776, digits: 2, text: '-17,76' },
      { value: -1, digits: 2, text: '-0,01' },
      { value: -1005, digits: 3, text: '-1,005' },
      { value: -200, digits: 2, text: '-2,00' },
      { value: -1, digits: 3, text: '-0,001' },
    ];
    for (const { value, digits, text } of cases) {
      expect(inputFixed(value, digits)).toBe(text);
      expect(parseFixed(text.slice(1), digits, 100000)).toBe(Math.abs(value));
      expect(parseFixed(text, digits, 100000)).toBeUndefined();
    }
  });

  it('сохраняет ноль, положительные значения и дополнение дробной части', () => {
    const cases = [
      { value: 0, digits: 2, text: '0,00' },
      { value: 1, digits: 2, text: '0,01' },
      { value: 1005, digits: 3, text: '1,005' },
      { value: 2000, digits: 3, text: '2,000' },
    ];
    for (const { value, digits, text } of cases) {
      expect(inputFixed(value, digits)).toBe(text);
      expect(parseFixed(text, digits, 100000)).toBe(value);
    }
  });
});
