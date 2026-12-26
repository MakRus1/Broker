import { expect, it } from 'vitest';
import { draftOf, updatePayload } from './shipmentDraft';

it('возвращает маршрут другой длины без чтения деталей обоих маршрутов', () => {
  for (const [originalSize, updatedSize] of [
    [1, 2],
    [2, 1],
    [1, 0],
    [0, 1],
  ]) {
    let originalReads = 0;
    let updatedReads = 0;
    const original = Array.from({ length: originalSize }, (_, index) => ({
      id: String(index),
      type: 'road',
      get details() {
        originalReads += 1;
        return index;
      },
    }));
    const updated = Array.from({ length: updatedSize }, (_, index) => ({
      id: String(index),
      type: 'road',
      get details() {
        updatedReads += 1;
        return index;
      },
    }));
    const baseline = { ...draftOf(), route_segments: original };
    const draft = { ...baseline, route_segments: updated };

    expect(updatePayload(draft, baseline, null, false).route_segments).toBe(updated);
    expect(originalReads).toBe(0);
    expect(updatedReads).toBe(0);
  }
});
