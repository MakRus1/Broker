import { CalendarDate } from '../../shared/dates/CalendarDate';
export interface ColumnFilter {
  field: string;
  values?: string[];
  query?: string;
  date_from?: CalendarDate;
  date_to?: CalendarDate;
  empty?: boolean;
  number?: NumberCondition;
  labels?: Record<string, string>;
}
export const numberOperators = ['eq', 'lt', 'le', 'gt', 'ge', 'between'] as const;
export type NumberOperator = (typeof numberOperators)[number];
/** Условие по числу в единицах API (копейки, тысячные доли); `to` только для «между». */
export interface NumberCondition {
  op: NumberOperator;
  value: number;
  to?: number;
}
export interface RegistryFieldMetadata {
  id: string;
  kind: 'values' | 'set' | 'date' | 'boolean' | 'number';
  sortable: boolean;
  /** Знаков после запятой: значение в API хранится как целое, умноженное на 10^scale. */
  scale?: number;
  lookup?: string;
  case_insensitive?: boolean;
}
// Display labels are owned by the frontend, never read from API metadata.
export interface RegistryField extends RegistryFieldMetadata {
  label: string;
}
export interface RegistryValue {
  value: string;
  label: string;
}
export function filterRequest(filters?: ColumnFilter[]) {
  return filters?.map(({ labels: _labels, ...filter }) => filter);
}
export function restoreColumnFilters(raw: unknown): ColumnFilter[] | undefined {
  if (!Array.isArray(raw) || raw.length > 32) return undefined;
  const used = new Set<string>();
  const result: ColumnFilter[] = [];
  for (const value of raw) {
    if (
      !value ||
      typeof value !== 'object' ||
      typeof value.field !== 'string' ||
      !/^[a-z_]{1,64}$/.test(value.field) ||
      used.has(value.field)
    )
      return undefined;
    used.add(value.field);
    const filter: ColumnFilter = { field: value.field };
    if (value.values !== undefined) {
      if (
        !Array.isArray(value.values) ||
        value.values.length > 200 ||
        value.values.some((x: unknown) => typeof x !== 'string' || x.length > 2000)
      )
        return undefined;
      filter.values = [...new Set<string>(value.values)];
    }
    if (typeof value.query === 'string' && value.query.length <= 256) filter.query = value.query;
    if (typeof value.empty === 'boolean') filter.empty = value.empty;
    if (value.number !== undefined) {
      const number = value.number;
      if (
        !number ||
        typeof number !== 'object' ||
        !numberOperators.includes(number.op) ||
        !Number.isSafeInteger(number.value) ||
        (number.to !== undefined && !Number.isSafeInteger(number.to)) ||
        (number.op === 'between') !== (number.to !== undefined)
      )
        return undefined;
      filter.number = {
        op: number.op,
        value: number.value,
        ...(number.to !== undefined ? { to: number.to } : {}),
      };
    }
    try {
      if (value.date_from)
        filter.date_from = CalendarDate.fromISO(
          value.date_from instanceof CalendarDate ? value.date_from.toString() : value.date_from,
        );
      if (value.date_to)
        filter.date_to = CalendarDate.fromISO(
          value.date_to instanceof CalendarDate ? value.date_to.toString() : value.date_to,
        );
    } catch {
      return undefined;
    }
    if (value.labels && typeof value.labels === 'object')
      filter.labels = Object.fromEntries(
        Object.entries(value.labels).filter(
          ([key, label]) =>
            filter.values?.includes(key) && typeof label === 'string' && label.length <= 2000,
        ),
      ) as Record<string, string>;
    result.push(filter);
  }
  return result;
}
export function splitFilterValues(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\n\r\t;,]+/)
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ];
}
/** Перевод введённого числа в целое API: «1 234,5» при scale 2 → 123450. */
export function parseScaledNumber(text: string, scale = 0): number | undefined {
  const match = /^(-)?(\d+)(?:[.,](\d*))?$/.exec(text.replace(/[\s\u00a0]/g, ''));
  if (!match || (match[3]?.length ?? 0) > scale) return undefined;
  const value = Number(`${match[1] ?? ''}${match[2]}${(match[3] ?? '').padEnd(scale, '0')}`);
  return Number.isSafeInteger(value) ? value : undefined;
}
export function formatScaledNumber(value: number, scale = 0, locale = 'ru') {
  const sign = value < 0 ? '-' : '';
  const digits = String(Math.abs(value)).padStart(scale + 1, '0');
  const whole = Number(digits.slice(0, digits.length - scale)).toLocaleString(locale);
  const fraction = scale ? digits.slice(digits.length - scale).replace(/0+$/, '') : '';
  return `${sign}${whole}${fraction ? (locale === 'ru' ? ',' : '.') + fraction : ''}`;
}
export function replaceFilters(current: ColumnFilter[], fields: string[], next: ColumnFilter[]) {
  return [...current.filter((filter) => !fields.includes(filter.field)), ...next];
}

/** Ограничение вложенного реестра: его поля нельзя снять локальными фильтрами. */
export type RegistryScope = { key: string; filters: ColumnFilter[] };
export function scopedFilters(filters: ColumnFilter[] | undefined, scope?: RegistryScope) {
  const fields = new Set(scope?.filters.map((filter) => filter.field));
  return [
    ...(filters ?? []).filter((filter) => !fields.has(filter.field)),
    ...(scope?.filters ?? []),
  ];
}
