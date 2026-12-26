export const VIRTUAL_COLUMN_THRESHOLD = 16;

export interface ColumnSlot {
  index?: number;
  width: number;
}

const offsetsByWidths = new WeakMap<readonly number[], number[]>();
const COLUMN_OVERSCAN = 320;

function columnOffsets(widths: readonly number[]) {
  const cached = offsetsByWidths.get(widths);
  if (cached) return cached;

  const offsets = [0];
  for (const width of widths) offsets.push(offsets[offsets.length - 1] + width);
  offsetsByWidths.set(widths, offsets);
  return offsets;
}

function findBoundary(count: number, beforeBoundary: (index: number) => boolean) {
  let first = 0;
  let end = count;
  while (first < end) {
    const middle = Math.floor((first + end) / 2);
    if (beforeBoundary(middle)) first = middle + 1;
    else end = middle;
  }
  return first;
}

// Разрывы также становятся колонками colgroup: браузер сохраняет полную ширину таблицы.
export function columnSlots(
  widths: readonly number[],
  left: number,
  viewport: number,
  pinned: readonly number[] = [],
): ColumnSlot[] {
  const offsets = columnOffsets(widths);
  const count = widths.length;
  left = Number.isFinite(left) ? left : 0;
  left = Math.min(Math.max(0, left), Math.max(0, offsets[count] - viewport));
  const windowStart = left - COLUMN_OVERSCAN;
  const windowEnd = left + viewport + COLUMN_OVERSCAN;
  const first = findBoundary(count, (index) => offsets[index + 1] <= windowStart);
  const end = findBoundary(count, (index) => offsets[index] < windowEnd);
  const retained = [...new Set(pinned)]
    .filter((index) => Number.isInteger(index) && index >= 0 && index < count)
    .sort((a, b) => a - b);

  const slots: ColumnSlot[] = [];
  let next = 0;
  function appendGap(end: number) {
    if (next < end) slots.push({ width: offsets[end] - offsets[next] });
  }
  function appendColumn(index: number) {
    appendGap(index);
    slots.push({ index, width: widths[index] });
    next = index + 1;
  }

  for (const index of retained) if (index < first) appendColumn(index);
  for (let index = first; index < end; index++) appendColumn(index);
  for (const index of retained) if (index >= Math.max(first, end)) appendColumn(index);
  appendGap(count);
  return slots;
}
