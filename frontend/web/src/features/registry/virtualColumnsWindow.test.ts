import { createElement, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { useVirtualColumns } from './useVirtualColumns';
import { columnSlots } from './virtualColumns';

it('после подготовки читает только небольшое число ширин при изменении окна и закреплений', () => {
  const count = 50_000;
  let reads = 0;
  const widths = new Proxy(Array<number>(count).fill(160), {
    get(target, property, receiver) {
      if (typeof property === 'string' && /^\d+$/.test(property)) reads++;
      return Reflect.get(target, property, receiver);
    },
  });
  columnSlots(widths, 0, 320);
  expect(reads).toBeGreaterThanOrEqual(count);

  for (const [left, viewport, pinned] of [
    [16_000, 320, [0, count - 1]],
    [32_000, 320, [0, count - 1]],
    [32_000, 640, [0, count - 1]],
    [32_000, 640, [1, count - 2]],
  ] as const) {
    reads = 0;
    const slots = columnSlots(widths, left, viewport, pinned);
    expect(reads).toBeLessThan(32);
    expect(slots[0].index ?? slots[1].index).toBe(pinned[0]);
    expect(slots.at(-1)?.index ?? slots.at(-2)?.index).toBe(pinned[1]);
    expect(slots).toContainEqual({ index: left / 160, width: 160 });
    expect(slots.reduce((sum, slot) => sum + slot.width, 0)).toBe(count * 160);
  }
});

it('исключает касающиеся границ столбцы и объединяет пропуски между видимыми столбцами', () => {
  const widths = Array<number>(13).fill(160);
  expect(columnSlots(widths, 640, 320, [10, 0, 10, 4, -1, 13, 1.5])).toEqual([
    { index: 0, width: 160 },
    { width: 160 },
    ...[2, 3, 4, 5, 6, 7].map((index) => ({ index, width: 160 })),
    { width: 320 },
    { index: 10, width: 160 },
    { width: 320 },
  ]);
  const expanded = columnSlots(widths, 640, 321);
  expect(expanded).toContainEqual({ index: 8, width: 160 });
  expect(columnSlots(widths, 639, 320)).toContainEqual({ index: 1, width: 160 });
});

it('учитывает новые ширины и ограничивает позицию при сокращении набора', () => {
  expect(columnSlots([900, 160, 160], 10_000, 160)).toEqual([
    { index: 0, width: 900 },
    { index: 1, width: 160 },
    { index: 2, width: 160 },
  ]);
  expect(columnSlots([900, 480, 160], 10_000, 160)).toEqual([
    { width: 900 },
    { index: 1, width: 480 },
    { index: 2, width: 160 },
  ]);
  expect(columnSlots([900, 480], 10_000, 160, [2])).toEqual([
    { width: 900 },
    { index: 1, width: 480 },
  ]);
  expect(columnSlots([], 10_000, 160, [0])).toEqual([]);
});

it('возвращает все столбцы с исходными индексами и ширинами при отключённой виртуализации', () => {
  const widths = Array.from({ length: 20 }, (_, index) => 500 + index / 2);
  function Columns() {
    const scroll = useRef<HTMLDivElement>(null);
    const slots = useVirtualColumns(scroll, widths, [19], false);
    const text = slots.map(({ index, width }) => `${index}:${width}`).join('|');
    return createElement('div', null, text);
  }
  const expected = widths.map((width, index) => `${index}:${width}`).join('|');
  expect(renderToStaticMarkup(createElement(Columns))).toBe(`<div>${expected}</div>`);
});
