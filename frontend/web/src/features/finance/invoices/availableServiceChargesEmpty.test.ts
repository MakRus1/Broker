import { describe, expect, it } from 'vitest';
import { availableServiceCharges } from './availableServiceCharges';

describe('availableServiceCharges с пустыми списками', () => {
  it('не читает выбранные идентификаторы при отсутствии кандидатов', () => {
    let reads = 0;
    const selected = [
      {
        get id() {
          reads += 1;
          return 'selected';
        },
      },
    ];
    const candidates: { id: string }[] = [];

    const result = availableServiceCharges(candidates, selected);

    expect(result).toEqual([]);
    expect(result).not.toBe(candidates);
    expect(reads).toBe(0);
    expect(candidates).toEqual([]);
    expect(selected).toHaveLength(1);
  });

  it('не читает идентификаторы кандидатов при пустом выборе и возвращает копию', () => {
    let reads = 0;
    const first = {
      get id() {
        reads += 1;
        return 'first';
      },
    };
    const second = {
      get id() {
        reads += 1;
        return 'second';
      },
    };
    const candidates = [first, second, first];
    const selected: { id: string }[] = [];

    const result = availableServiceCharges(candidates, selected);

    expect(result).not.toBe(candidates);
    expect(result).toHaveLength(3);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(result[2]).toBe(first);
    expect(reads).toBe(0);
    expect(candidates).toHaveLength(3);
    expect(selected).toEqual([]);
  });

  it('исключает все выбранные идентификаторы, сохраняя порядок и входные списки', () => {
    const first = { id: 'keep' };
    const excluded = { id: 'remove' };
    const otherExcluded = { id: 'remove-other' };
    const second = { id: 'keep' };
    const candidates = Object.freeze([first, excluded, second, otherExcluded, excluded, first]);
    const selected = Object.freeze([{ id: 'remove' }, { id: 'remove-other' }]);

    const result = availableServiceCharges(candidates, selected);

    expect(result).not.toBe(candidates);
    expect(result).toHaveLength(3);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
    expect(result[2]).toBe(first);
    expect(candidates).toEqual([first, excluded, second, otherExcluded, excluded, first]);
    expect(selected).toEqual([{ id: 'remove' }, { id: 'remove-other' }]);
  });
});
