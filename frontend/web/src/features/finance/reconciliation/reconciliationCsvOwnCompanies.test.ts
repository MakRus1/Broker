import { expect, it } from 'vitest';
import { translate } from '../../../../../shared/i18n/catalog';
import { isoDate } from '../../../shared/dates/calendar';
import { reconciliationCsv, type ReconciliationContext } from './reconciliation';

it('выводит только собственные названия юрлиц в порядке операций', () => {
  const context: ReconciliationContext = {
    counterparty: 'Клиент',
    ownCompany: 'Все',
    ownCompanies: { constructor: 'Собственный конструктор', known: 'ООО "Ромашка"' },
    contract: 'Договор',
    from: '01.10.2026',
    to: '31.10.2026',
  };
  const ids = ['toString', 'missing', 'constructor', 'known', 'valueOf'];
  const operations = ids.map((own_company_id, index) => ({
    id: String(index),
    kind: 'receipt' as const,
    date: isoDate('2026-10-02'),
    number: String(index),
    own_company_id,
    currency: 'RUB',
    debit_minor: '0',
    credit_minor: '100',
    balance_minor: '-100',
  }));
  const csv = reconciliationCsv({ totals: [], operations }, context);
  const receipt = translate('ru', 'entity.receipt');
  const names = ['', '', 'Собственный конструктор', 'ООО ""Ромашка""', ''];
  const expectedRows = names.map(
    (name, index) => `"RUB";"02.10.2026";"${receipt} № ${index}";"${name}";"0,00";"1,00";"−1,00"`,
  );

  expect(csv.split('\r\n').slice(-ids.length)).toEqual(expectedRows);

  const withoutConstructor = { ...context, ownCompanies: { known: 'ООО "Ромашка"' } };
  const csvWithoutConstructor = reconciliationCsv({ totals: [], operations }, withoutConstructor);
  const namesWithoutConstructor = ['', '', '', 'ООО ""Ромашка""', ''];
  const expectedRowsWithoutConstructor = namesWithoutConstructor.map(
    (name, index) => `"RUB";"02.10.2026";"${receipt} № ${index}";"${name}";"0,00";"1,00";"−1,00"`,
  );

  expect(csvWithoutConstructor.split('\r\n').slice(-ids.length)).toEqual(
    expectedRowsWithoutConstructor,
  );
});
