import { expect, it } from 'vitest';
import { visibleRowIndices } from './virtualRows';

it('игнорирует дробный и неконечный фокус', () => {
  const offsets = Array.from({ length: 31 }, (_, index) => index * 100);
  const rows = (focus?: number) => visibleRowIndices(offsets, 1200, 100, focus);
  const base = rows();

  for (const focus of [2.5, 25.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect(rows(focus)).toEqual(base);
  }
});

it('сохраняет порядок и границы целочисленного фокуса', () => {
  const offsets = Array.from({ length: 31 }, (_, index) => index * 100);
  const rows = (focus?: number) => visibleRowIndices(offsets, 1200, 100, focus);
  const base = rows();

  expect(rows(0)).toEqual([0, ...base]);
  expect(rows(29)).toEqual([...base, 29]);
  expect(rows(10)).toEqual(base);
  expect(rows(-1)).toEqual(base);
  expect(rows(30)).toEqual(base);
  expect(visibleRowIndices([0], 1200, 100, 0)).toEqual([]);
});
