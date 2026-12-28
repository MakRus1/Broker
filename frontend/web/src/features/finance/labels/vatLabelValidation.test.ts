import { describe, expect, it } from 'vitest';
import { translate, type Locale } from '../../../../../shared/i18n/catalog';
import { vatLabel } from './financialLabels';

describe('Отображение ставки НДС', () => {
  for (const locale of ['ru', 'en'] as Locale[]) {
    it(`показывает отсутствующую ставку для повреждённых значений (${locale})`, () => {
      const missing = vatLabel({ vat_mode: 'rate', vat_rate_basis_points: null }, locale);
      expect(missing).toBe(translate(locale, 'ui.vatMissing'));
      for (const rate of [NaN, Infinity, -Infinity, 0.5, -1, 10001]) {
        expect(vatLabel({ vat_mode: 'rate', vat_rate_basis_points: rate }, locale)).toBe(missing);
      }
    });

    it(`сохраняет допустимые ставки и приоритет освобождения (${locale})`, () => {
      for (const [rate, label] of [
        [0, '0%'],
        [1, '0,01%'],
        [2250, '22,5%'],
        [10000, '100%'],
      ] as const) {
        expect(vatLabel({ vat_mode: 'rate', vat_rate_basis_points: rate }, locale)).toBe(label);
      }
      for (const rate of [null, NaN, -1, 10001, 0, 10000]) {
        expect(vatLabel({ vat_mode: 'exempt', vat_rate_basis_points: rate }, locale)).toBe(
          translate(locale, 'ui.noVat'),
        );
      }
    });
  }
});
