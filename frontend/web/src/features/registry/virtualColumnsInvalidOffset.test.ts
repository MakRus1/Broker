import { expect, it } from 'vitest';
import { columnSlots } from './virtualColumns';

it('сохраняет видимые и закреплённые столбцы при некорректном смещении', () => {
  const widths = Array<number>(100).fill(160);
  const pinned = [0, 50, 99];
  const expected = columnSlots(widths, 0, 320, pinned);

  expect(expected).toContainEqual({ index: 1, width: 160 });
  expect(expected).toContainEqual({ index: 50, width: 160 });
  expect(expected).toContainEqual({ index: 99, width: 160 });
  expect(expected.reduce((sum, slot) => sum + slot.width, 0)).toBe(16_000);
  for (const left of [NaN, Infinity, -Infinity]) {
    expect(columnSlots(widths, left, 320, pinned)).toEqual(expected);
  }

  const scrolled = columnSlots(widths, 8_000, 320, pinned);
  expect(scrolled).toContainEqual({ index: 0, width: 160 });
  expect(scrolled).not.toContainEqual({ index: 1, width: 160 });
  expect(scrolled).toContainEqual({ index: 49, width: 160 });
  expect(scrolled).toContainEqual({ index: 50, width: 160 });
  expect(scrolled).toContainEqual({ index: 99, width: 160 });
  expect(scrolled.reduce((sum, slot) => sum + slot.width, 0)).toBe(16_000);
  expect(columnSlots(widths, -160, 320, pinned)).toEqual(expected);
  expect(columnSlots(widths, 20_000, 320, pinned)).toEqual(
    columnSlots(widths, 15_680, 320, pinned),
  );
});
