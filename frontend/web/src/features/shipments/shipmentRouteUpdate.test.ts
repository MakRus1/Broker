import { expect, it } from 'vitest';
import { draftOf, updatePayload } from './shipmentDraft';

it('does not traverse a shared route regardless of its size', () => {
  for (const size of [1, 1000]) {
    let reads = 0;
    const route = Array.from({ length: size }, (_, index) => ({
      id: String(index),
      type: 'road',
      get nested() {
        reads += 1;
        return { value: index };
      },
    }));
    const baseline = { ...draftOf(), route_segments: route };
    const draft = { ...baseline, reference: 'changed' };
    const result = updatePayload(draft, baseline, null, false);
    expect(result.route_segments).toBeUndefined();
    expect(result.reference).toBe('changed');
    expect(reads).toBe(0);
  }
});

it('preserves comparison and other field rules for distinct routes without mutation', () => {
  const route = [
    { id: 'a', type: 'road', nested: { value: 1 } },
    { id: 'b', type: 'sea', nested: { value: 2 } },
  ];
  const baseline = { ...draftOf(), route_segments: route, logist: 'operator', number: ' 42 ' };
  const copy = structuredClone(baseline);
  const before = structuredClone(baseline);
  expect(updatePayload(copy, baseline, 'operator', true)).toMatchObject({
    route_segments: undefined,
    logist: undefined,
    number: '42',
  });
  const reordered = { ...copy, route_segments: [...copy.route_segments].reverse() };
  expect(updatePayload(reordered, baseline, 'operator', false).route_segments).toBe(
    reordered.route_segments,
  );
  const changed = structuredClone(copy);
  changed.route_segments[0].nested.value = 3;
  changed.logist = ' ';
  const result = updatePayload(changed, baseline, 'operator', false);
  expect(result.route_segments).toBe(changed.route_segments);
  expect(result.logist).toBeNull();
  expect(result.number).toBeUndefined();
  const cleared = { ...copy, route_segments: [] };
  expect(updatePayload(cleared, baseline, 'operator', true).route_segments).toEqual([]);
  expect(baseline).toEqual(before);
  expect(copy).toEqual(before);
});
