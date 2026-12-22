import { expect, it, vi } from 'vitest';
import { restoreSavedViews } from './savedViews';

it('does not inspect nested data of a duplicate accepted view', () => {
  const first = { id: 'one', name: ' First ', query: {}, columns: [] };
  const accessNested = vi.fn(() => 'unexpected');
  const duplicate = {
    id: 'one',
    name: 'Duplicate',
    query: {
      get nested() {
        return accessNested();
      },
    },
    columns: [],
  };

  expect(restoreSavedViews([first, duplicate])).toEqual([{ ...first, name: 'First' }]);
  expect(accessNested).not.toHaveBeenCalled();
});

it('accepts the first valid occurrence in input order within the first 20 positions', () => {
  const invalid = { id: 'one', name: ' ', query: {}, columns: [] };
  const oversized = { id: 'two', name: 'Large', query: { text: 'x'.repeat(24000) }, columns: [] };
  const first = { id: 'one', name: 'First', query: {}, columns: [] };
  const second = { id: 'two', name: 'Second', query: {}, columns: [] };
  const filler = Array.from({ length: 15 }, () => null);
  const atLimit = { id: 'alpha', name: 'At limit', query: {}, columns: [] };
  const beyondLimit = { id: 'three', name: 'Beyond', query: {}, columns: [] };

  expect(
    restoreSavedViews([invalid, oversized, first, second, ...filler, atLimit, beyondLimit]),
  ).toEqual([first, second, atLimit]);
});
