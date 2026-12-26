import { describe, expect, it } from 'vitest';
import { changedSegments, type PlannedRouteSegment } from './transportation';

const segment = (id: string): PlannedRouteSegment => ({ id, mode: 'international_road' });

describe('Сравнение участков перевозки', () => {
  it('не читает вложенные данные удалённых участков, в том числе при пустом маршруте', () => {
    let reads = 0;
    const removed: PlannedRouteSegment = {
      ...segment('removed'),
      international_road: {
        get planned_border_crossings() {
          reads += 1;
          return ['Граница'];
        },
      },
    };
    const retained = segment('retained');

    expect(changedSegments([removed, retained], [retained])).toEqual([]);
    expect(changedSegments([removed, retained], [])).toEqual([]);
    expect(reads).toBe(0);
  });

  it('сохраняет порядок, нормализует переходы и выбирает последнюю исходную запись', () => {
    const first = { ...segment('duplicate'), contractor_id: 'first' };
    const last = { ...segment('duplicate'), contractor_id: 'last' };
    const unchanged = {
      ...segment('border'),
      international_road: { planned_border_crossings: [' Граница ', ''] },
    };
    const normalized = {
      ...segment('border'),
      international_road: { planned_border_crossings: ['Граница'] },
    };
    const changed = { ...last, contractor_id: 'updated' };
    const added = segment('added');
    const before = [first, unchanged, last];
    const after = [added, normalized, changed];
    const beforeSnapshot = JSON.stringify(before);
    const afterSnapshot = JSON.stringify(after);

    expect(changedSegments(before, [last, normalized])).toEqual([]);
    expect(changedSegments(before, after)).toEqual([added, changed]);
    expect(changedSegments(before, [changed, normalized, added])).toEqual([changed, added]);
    expect(JSON.stringify(before)).toBe(beforeSnapshot);
    expect(JSON.stringify(after)).toBe(afterSnapshot);
  });
});
