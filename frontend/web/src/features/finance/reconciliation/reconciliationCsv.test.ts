import { translate, type Locale } from '../../../../../shared/i18n/catalog';
import { isoDate } from '../../../shared/dates/calendar';
import { expect, it } from 'vitest';
import {
  reconciliationCsv,
  type Reconciliation,
  type ReconciliationContext,
} from './reconciliation';

const context: ReconciliationContext = {
  counterparty: '  ="Клиент";\r\nФилиал',
  ownCompany: '\t+Компания',
  ownCompanies: { own: '  @Компания' },
  contract: ' -Договор',
  from: '01.10.2026',
  to: '31.10.2026',
};

function expectedHeader(locale: Locale) {
  const label = (key: Parameters<typeof translate>[1]) => `"${translate(locale, key)}"`;
  return [
    '\ufeff' + label('forms.reconciliationStatement'),
    `${label('registryField.counterparty_id')};"'  =""Клиент"";\r\nФилиал"`,
    `${label('forms.ownLegalEntity')};"'\t+Компания"`,
    `${label('registryField.contract_id')};"' -Договор"`,
    `${label('reconciliation.period')};"01.10.2026";"31.10.2026"`,
    label('reconciliation.currentState'),
    '',
    [
      label('registryField.currency'),
      label('forms.date'),
      label('forms.document'),
      label('forms.ownLegalEntity'),
      label('forms.debit'),
      label('forms.credit'),
      label('forms.balance'),
    ].join(';'),
  ].join('\r\n');
}

it.each(['ru', 'en'] as const)('сохраняет весь CSV пустой сверки для %s', (locale) => {
  expect(reconciliationCsv({ totals: [], operations: [] }, context, locale)).toBe(
    expectedHeader(locale),
  );
});

it.each(['ru', 'en'] as const)('сохраняет весь CSV большой сверки для %s', (locale) => {
  const operations = Array.from({ length: 2048 }, (_, index) => {
    const isRub = index % 2 === 0;
    return {
      id: String(index),
      kind: 'receipt' as const,
      date: isoDate(isRub ? '2026-10-31' : '2026-10-02'),
      number: `П-"${index}"`,
      own_company_id: isRub ? 'own' : 'missing',
      currency: isRub ? 'RUB' : 'EUR',
      debit_minor: '0',
      credit_minor: isRub ? '100' : '250',
      balance_minor: isRub ? '-100' : '-250',
    };
  });
  const data: Reconciliation = {
    operations,
    totals: [
      {
        currency: 'EUR',
        opening_minor: '0',
        debit_minor: '0',
        credit_minor: '256000',
        closing_minor: '-256000',
      },
      {
        currency: 'RUB',
        opening_minor: '500',
        debit_minor: '0',
        credit_minor: '102400',
        closing_minor: '-101900',
      },
    ],
  };
  const opening = translate(locale, 'forms.openingBalance');
  const receipt = translate(locale, 'entity.receipt');
  const turnover = translate(locale, 'reconciliation.turnover');
  const expectedOperations = Array.from({ length: 1024 }, (_, pair) => [
    `"RUB";"31.10.2026";"${receipt} № П-""${pair * 2}""";"'  @Компания";"0,00";"1,00";"−1,00"`,
    `"EUR";"02.10.2026";"${receipt} № П-""${pair * 2 + 1}""";"";"0,00";"2,50";"−2,50"`,
  ]).flat();
  const expected = [
    expectedHeader(locale),
    `"EUR";"";"${opening}";"";"";"";"0,00"`,
    `"RUB";"";"${opening}";"";"";"";"5,00"`,
    ...expectedOperations,
    `"EUR";"";"${turnover}";"";"0,00";"2\u00a0560,00";"−2\u00a0560,00"`,
    `"RUB";"";"${turnover}";"";"0,00";"1\u00a0024,00";"−1\u00a0019,00"`,
  ].join('\r\n');

  expect(reconciliationCsv(data, context, locale)).toBe(expected);
});
