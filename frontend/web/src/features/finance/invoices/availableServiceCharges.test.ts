import { describe, expect, it } from 'vitest';
import { availableServiceCharges } from './availableServiceCharges';

describe('availableServiceCharges', () => {
  it('reads each identifier once when no candidates are selected', () => {
    let candidateReads = 0;
    let selectedReads = 0;
    const candidates = Array.from({ length: 160 }, (_, index) => ({
      get id() {
        candidateReads += 1;
        return `candidate-${index}`;
      },
    }));
    const selected = Array.from({ length: 120 }, (_, index) => ({
      get id() {
        selectedReads += 1;
        return `selected-${index}`;
      },
    }));

    const available = availableServiceCharges(candidates, selected);

    expect(available).toHaveLength(candidates.length);
    expect(candidateReads).toBe(candidates.length);
    expect(selectedReads).toBe(selected.length);
  });

  it('preserves order and duplicates while adding and removing selected identifiers', () => {
    const first = { id: 'delivery', name: 'Первая доставка' };
    const second = { id: 'delivery', name: 'Вторая доставка' };
    const storage = { id: 'storage', name: 'Хранение' };
    const insurance = { id: 'insurance', name: 'Страхование' };
    const candidates = [first, storage, second, insurance];
    const selected = [{ id: 'storage' }];

    expect(availableServiceCharges(candidates, selected)).toEqual([first, second, insurance]);

    const afterAdding = [...selected, { id: 'delivery' }];
    expect(availableServiceCharges(candidates, afterAdding)).toEqual([insurance]);

    const afterRemoving = afterAdding.filter((charge) => charge.id !== 'delivery');
    expect(availableServiceCharges(candidates, afterRemoving)).toEqual([first, second, insurance]);
  });
});
