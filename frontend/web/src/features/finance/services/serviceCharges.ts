import type { FinancialLabel, VatMode } from '../labels/financialLabels';
import type {
  ServiceChargeScope,
  ServiceCharge,
  CurrencyTotal,
  ServiceChargeSummary,
  ExchangeRate,
  ReportingSummary,
} from '../../../shared/api/bff';
export type {
  ServiceChargeScope,
  ServiceCharge,
  CurrencyTotal,
  ServiceChargeSummary,
  ExchangeRate,
  ReportingSummary,
};
export function parseFixed(text: string, digits: number, maximum: number): number | undefined {
  const match = new RegExp(`^(\\d+)(?:[.,](\\d{1,${digits}}))?$`).exec(text.trim());
  if (!match) return undefined;
  const value =
    BigInt(match[1]) * 10n ** BigInt(digits) + BigInt((match[2] ?? '').padEnd(digits, '0'));
  return value <= BigInt(maximum) ? Number(value) : undefined;
}
export function formatFixed(value: number | bigint | string, digits: number): string {
  const amount = BigInt(value);
  const sign = amount < 0n ? '−' : '';
  const absolute = amount < 0n ? -amount : amount;
  const scale = 10n ** BigInt(digits);
  return `${sign}${(absolute / scale).toLocaleString('ru-RU')},${String(absolute % scale).padStart(digits, '0')}`;
}
export function inputFixed(value: number, digits: number): string {
  return (
    (BigInt(value) / 10n ** BigInt(digits)).toString() +
    ',' +
    String(value % 10 ** digits).padStart(digits, '0')
  );
}
