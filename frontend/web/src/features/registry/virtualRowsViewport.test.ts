import { expect, it } from 'vitest';
import { visibleRowIndices } from './virtualRows';

const offsets = Array.from({ length: 51 }, (_, index) => index * 100);
const middleRows = Array.from({ length: 13 }, (_, index) => index + 18);
const firstRows = Array.from({ length: 9 }, (_, index) => index);
const nonFiniteValues = [NaN, Infinity, -Infinity];

it.each([...nonFiniteValues, -800])('считает высоту %s нулевой в середине списка', (height) => {
  expect(visibleRowIndices(offsets, 2400, height)).toEqual(middleRows);
  expect(visibleRowIndices(offsets, 2400, height, 2)).toEqual([2, ...middleRows]);
  expect(visibleRowIndices(offsets, 2400, height, 49)).toEqual([...middleRows, 49]);
  expect(visibleRowIndices(offsets, 2400, height, 24)).toEqual(middleRows);
});

it.each(nonFiniteValues)('считает верхнюю координату %s нулевой и сохраняет высоту', (top) => {
  expect(visibleRowIndices(offsets, top, 200, 49)).toEqual([...firstRows, 49]);
});

it('сохраняет запас при конечных размерах и возвращает пустой список без строк', () => {
  expect(visibleRowIndices(offsets, 2400, 200)).toEqual([...middleRows, 31, 32]);
  expect(visibleRowIndices([0], 2400, NaN, 0)).toEqual([]);
});
