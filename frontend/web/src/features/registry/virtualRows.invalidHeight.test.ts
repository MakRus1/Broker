import { expect, it } from 'vitest';
import { rowAt, rowOffsets, VIRTUAL_ROW_ESTIMATE } from './virtualRows';

it.each([NaN, Infinity, -Infinity, 0, -1])(
  'заменяет некорректную высоту %s оценкой и сохраняет последующие смещения',
  (invalidHeight) => {
    const heights = new Map([
      ['first', 10.5],
      ['invalid', invalidHeight],
      ['last', 4.25],
    ]);
    const originalEntries = Array.from(heights.entries());
    const offsets = rowOffsets(['first', 'invalid', 'missing', 'last'], heights);

    expect(offsets).toEqual([
      0,
      10.5,
      10.5 + VIRTUAL_ROW_ESTIMATE,
      10.5 + 2 * VIRTUAL_ROW_ESTIMATE,
      14.75 + 2 * VIRTUAL_ROW_ESTIMATE,
    ]);
    expect(rowAt(offsets, 10.5 - 0.01)).toBe(0);
    expect(rowAt(offsets, 10.5)).toBe(1);
    expect(rowAt(offsets, 10.5 + VIRTUAL_ROW_ESTIMATE)).toBe(2);
    expect(rowAt(offsets, 10.5 + 2 * VIRTUAL_ROW_ESTIMATE)).toBe(3);
    expect(Array.from(heights.entries())).toEqual(originalEntries);
  },
);
