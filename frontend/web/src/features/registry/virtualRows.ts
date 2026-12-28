export const VIRTUAL_ROW_ESTIMATE = 88;
export const VIRTUAL_ROW_THRESHOLD = 150;

export function rowOffsets(ids: readonly string[], heights: ReadonlyMap<string, number>) {
  const offsets = [0];
  for (const id of ids) {
    const height = heights.get(id);
    const validHeight = height !== undefined && Number.isFinite(height) && height > 0;
    offsets.push(offsets[offsets.length - 1] + (validHeight ? height : VIRTUAL_ROW_ESTIMATE));
  }
  return offsets;
}

export function rowAt(offsets: readonly number[], position: number) {
  let low = 0,
    high = offsets.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high + 1) / 2);
    if (offsets[middle] <= position) low = middle;
    else high = middle - 1;
  }
  return Math.min(low, Math.max(0, offsets.length - 2));
}

export function visibleRowIndices(
  offsets: readonly number[],
  top: number,
  height: number,
  focused?: number,
) {
  const count = offsets.length - 1;
  if (!count) return [];
  const safeTop = Number.isFinite(top) ? top : 0;
  const safeHeight = Number.isFinite(height) ? Math.max(0, height) : 0;
  const start = rowAt(offsets, Math.max(0, safeTop - 600));
  const end = Math.min(count, rowAt(offsets, Math.max(0, safeTop + safeHeight + 600)) + 1);
  const indices = Array.from({ length: end - start }, (_, index) => start + index);
  if (
    focused !== undefined &&
    Number.isInteger(focused) &&
    focused >= 0 &&
    focused < count &&
    (focused < start || focused >= end)
  ) {
    if (focused < start) indices.unshift(focused);
    else indices.push(focused);
  }
  return indices;
}
