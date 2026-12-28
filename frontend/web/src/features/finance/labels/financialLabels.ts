import { translate, type Locale } from '../../../../../shared/i18n/catalog';
import type { FinancialLabel } from '../../../shared/api/bff';
export const financialLabelDirections = {
  income: 'Доход',
  expense: 'Расход',
  both: 'Доход и расход',
} as const;
export const financialLabelUnits = {
  container: 'Контейнер',
  transportation: 'Перевозка',
  ton: 'Тонна',
  day: 'Сутки',
  piece: 'Штука',
} as const;
// Десятичный ввод переводится в целое число без промежуточного float.
export function parseVatRate(text: string): number | undefined {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  const value = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return value <= 10000 ? value : undefined;
}
export function formatVatRate(value: number): string {
  const fraction = String(value % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  return `${Math.floor(value / 100)}${fraction ? ',' + fraction : ''}`;
}
export function vatLabel(
  value: Pick<FinancialLabel, 'vat_mode' | 'vat_rate_basis_points'>,
  locale: Locale = 'ru',
) {
  return value.vat_mode === 'exempt'
    ? translate(locale, 'ui.noVat')
    : value.vat_rate_basis_points === null ||
        !Number.isInteger(value.vat_rate_basis_points) ||
        value.vat_rate_basis_points < 0 ||
        value.vat_rate_basis_points > 10000
      ? translate(locale, 'ui.vatMissing')
      : `${formatVatRate(value.vat_rate_basis_points)}%`;
}
