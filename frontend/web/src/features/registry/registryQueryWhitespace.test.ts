import { describe, expect, it } from 'vitest';
import {
  restoreShipmentQuery,
  restoreTransportationQuery,
  restoreCounterpartyQuery,
  restoreContractQuery,
  restoreFinancialLabelQuery,
  restoreInvoiceQuery,
} from './registryQueryPreferences';

const restorers = [
  ['отгрузки', restoreShipmentQuery],
  ['перевозки', restoreTransportationQuery],
  ['контрагенты', restoreCounterpartyQuery],
  ['договоры', restoreContractQuery],
  ['финансовые метки', restoreFinancialLabelQuery],
  ['счета', restoreInvoiceQuery],
] as const;

describe.each(restorers)('восстановление сортировки: %s', (_name, restore) => {
  it('использует сортировку без ключа для пробелов, табуляции и неразрывного пробела', () => {
    const defaultSort = restore({}).sort;
    for (const sort of [' ', '   ', '\t', '\u00a0', ' \t\u00a0 ']) {
      expect(restore({ sort }).sort).toBe(defaultSort);
    }
  });

  it('сохраняет непустое имя и ограничивает его длину', () => {
    const defaultSort = restore({}).sort;
    for (const sort of [' field ', `${'a'.repeat(62)}  `]) {
      expect(restore({ sort }).sort).toBe(sort);
    }
    expect(restore({ sort: 'a'.repeat(65) }).sort).toBe(defaultSort);
  });

  it('сохраняет направление и фильтры при восстановлении сортировки', () => {
    const filters = [{ field: 'type', values: ['air'] }];
    for (const descending of [true, false]) {
      const restored = restore({ sort: ' \t', descending, filters });
      expect(restored.sort).toBe(restore({}).sort);
      expect(restored.descending).toBe(descending);
      expect(restored.filters).toEqual(filters);
    }
  });
});
