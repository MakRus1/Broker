import { expect, it } from 'vitest';
import type { ChangeEvent } from '../../../shared/ui/record/ChangeHistory';
import { financialHistoryTitle } from './historyTypes';

const invoice: ChangeEvent = {
  id: 1,
  revision: 1,
  action: 'create_invoice',
  entity: 'invoice',
  occurred_at: '2026-10-31T12:00:00Z',
  changes: [{ field: 'archived', kind: 'flag', before: ['false'], after: ['true'] }],
};

it('создание документа имеет приоритет над архивированием без чтения изменений', () => {
  let reads = 0;
  const changes = new Proxy(invoice.changes, {
    get(target, key, receiver) {
      if (key === '0') reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  const title = financialHistoryTitle({ ...invoice, changes }, 'invoices', 'ru');
  expect(title).toBe('Счёт: создание');
  expect(reads).toBe(0);
});

it('учитывает архивирование и восстановление вне создания', () => {
  const later = { ...invoice, revision: 2 };
  expect(financialHistoryTitle(later, 'invoices', 'ru')).toBe('Счёт: архивирование');
  expect(financialHistoryTitle({ ...invoice, action: 'update_invoice' }, 'invoices', 'ru')).toBe(
    'Счёт: архивирование',
  );
  const restored: ChangeEvent = {
    ...later,
    changes: [{ field: 'archived', kind: 'flag', before: ['true'], after: ['false'] }],
  };
  expect(financialHistoryTitle(restored, 'invoices', 'ru')).toBe('Счёт: восстановление');
});

it('при создании связанного документа показывает событие связи', () => {
  const linked: ChangeEvent = {
    ...invoice,
    changes: [{ field: 'invoice', kind: 'ref', after: ['id'] }],
  };
  expect(financialHistoryTitle(linked, 'service-charges', 'ru')).toBe('Услуга включена в счёт');
  const payment: ChangeEvent = {
    ...invoice,
    entity: 'payment',
    action: 'create_payment',
    changes: [{ field: 'allocation', kind: 'money', after: ['100 RUB'] }],
  };
  expect(financialHistoryTitle(payment, 'invoices', 'ru')).toBe('Распределена оплата');
});
