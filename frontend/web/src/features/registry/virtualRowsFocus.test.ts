import { it, expect } from 'vitest';
import { visibleRowIndices } from './virtualRows';

it('keeps focus in order without duplicates', () => {
  const offsets = Array.from({ length: 31 }, (_, i) => i * 100);
  const base = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];
  const rows = (focus?: number) => visibleRowIndices(offsets, 1200, 100, focus);
  expect(rows(2)).toEqual([2, ...base]);
  expect(rows(25)).toEqual([...base, 25]);
  expect(rows(10)).toEqual(base);
  expect(rows()).toEqual(base);
  expect(rows(-1)).toEqual(base);
  expect(rows(30)).toEqual(base);
  expect(visibleRowIndices([0], 1200, 100)).toEqual([]);
});
