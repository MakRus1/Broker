import { describe, expect, it, vi } from 'vitest';
import { restoreShipmentQuery, restoreTransportationQuery } from './registryQueryPreferences';

const decoders = [restoreShipmentQuery, restoreTransportationQuery];

describe.each(decoders)('восстановление групп маршрута', (restore) => {
  it.each([{ filters: [] }, { filters: [{ field: 'INVALID' }] }, null])(
    'останавливается на непригодной группе и не читает хвост',
    (invalid) => {
      const tail = vi.fn(() => ({ filters: [{ field: 'tail', query: 'x' }] }));
      const groups = [{ filters: [{ field: 'mode', values: ['rail'] }] }, invalid, null];
      Object.defineProperty(groups, 2, { get: tail });

      expect(restore({ route_filters: groups }).route_filters).toBeUndefined();
      expect(tail).not.toHaveBeenCalled();
    },
  );

  it('сохраняет порядок, остальные фильтры и сортировку', () => {
    const groups = [
      { filters: [{ field: 'mode', values: ['rail'] }] },
      { filters: [{ field: 'port', query: 'test' }] },
    ];
    const filters = [{ field: 'status', values: ['active'] }];
    expect(
      restore({ route_filters: groups, filters, sort: 'name', descending: true }),
    ).toMatchObject({ route_filters: groups, filters, sort: 'name', descending: true });
  });

  it('сохраняет пустой массив и принимает не более восьми групп', () => {
    const group = { filters: [{ field: 'mode', values: ['rail'] }] };
    expect(restore({ route_filters: [] }).route_filters).toEqual([]);
    expect(restore({ route_filters: Array(8).fill(group) }).route_filters).toEqual(
      Array(8).fill(group),
    );
    expect(restore({ route_filters: Array(9).fill(group) }).route_filters).toBeUndefined();
  });
});
