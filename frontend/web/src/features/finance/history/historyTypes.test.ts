import type { HistoryChange } from '../../../shared/api/bff';
import { describe, expect, it } from 'vitest';
import type { ChangeEvent } from '../../../shared/ui/record/ChangeHistory';
import { historyValueText } from '../../../shared/ui/record/HistoryChanges';
import { financialHistoryFormat, financialHistoryTitle } from './historyTypes';

const text = (change: HistoryChange, values?: string[], locale: 'ru' | 'en' = 'ru') =>
  historyValueText(change, values, locale, financialHistoryFormat).replace(/\s/g, ' ');

const event = (changes: HistoryChange[], extra: Partial<ChangeEvent> = {}): ChangeEvent => ({
  id: 1,
  action: 'update_invoice',
  revision: 2,
  actor: 'issuer#author',
  occurred_at: '2026-10-31T12:00:00Z',
  changes,
  ...extra,
});

describe('История финансовых документов', () => {
  it('показывает сумму с валютой одним значением и без потери точности', () => {
    const money: HistoryChange = { field: 'total_minor', kind: 'money', scale: 2 };
    expect(text(money, ['9007199254740991 RUB'])).toBe('90 071 992 547 409,91 RUB');
    expect(text(money, ['0 USD'])).toBe('0,00 USD');
    expect(text(money, [])).toBe('Не указано');
  });
  it('показывает количество, курс и ставку НДС', () => {
    expect(text({ field: 'quantity_milli', kind: 'number', scale: 3 }, ['1234'])).toBe('1,234');
    expect(text({ field: 'vat_rate_basis_points', kind: 'number', scale: 2 }, ['2000'])).toBe(
      '20%',
    );
    expect(text({ field: 'invoice_rate.date', kind: 'date' }, ['2026-10-31'])).toBe('31.10.2026');
  });
  it('переводит коды, но не пользовательский текст', () => {
    expect(text({ field: 'direction', kind: 'code' }, ['income'], 'en')).toBe('Income');
    expect(text({ field: 'price_mode', kind: 'code' }, ['gross'], 'en')).toBe('Incl. VAT');
    expect(text({ field: 'note', kind: 'text' }, ['Нет'], 'en')).toBe('Нет');
  });
  it('называет события документа и связей', () => {
    expect(financialHistoryTitle(event([]), 'invoices', 'ru')).toBe('Счёт: изменение');
    expect(
      financialHistoryTitle(
        event([{ field: 'archived', kind: 'flag', before: ['false'], after: ['true'] }]),
        'payments',
        'ru',
      ),
    ).toBe('Платёж: архивирование');
    const linked = event([{ field: 'invoice', kind: 'ref', before: [], after: ['id'] }], {
      entity: 'invoice',
    });
    expect(financialHistoryTitle(linked, 'service-charges', 'ru')).toBe('Услуга включена в счёт');
    const allocation = event(
      [{ field: 'allocation', kind: 'money', before: ['100 RUB'], after: [] }],
      { entity: 'payment' },
    );
    expect(financialHistoryTitle(allocation, 'invoices', 'ru')).toBe(
      'Отменено распределение оплаты',
    );
  });
});
