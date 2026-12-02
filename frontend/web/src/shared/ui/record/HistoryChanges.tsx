import { Fragment, type ReactNode } from 'react';
import { translate, type Locale, type MessageKey } from '../../../../../shared/i18n/catalog';
import { useLocalization } from '../../../features/localization/Localization';
import { formatScaledNumber } from '../../../features/registry/registryFilters';
import { registryValueLabel } from '../../../features/registry/registryLabels';
import { CalendarDate } from '../../dates/CalendarDate';
import { EmployeeName } from '../../profile/EmployeeName';
import type { Session } from '../../api/session';
import { RecordHistoryDiff } from './RecordHistory';

/** Вид значения в записи истории; совпадает с видами полей реестров. */
export type HistoryValueKind =
  'text' | 'code' | 'ref' | 'date' | 'number' | 'flag' | 'set' | 'list' | 'money';

/** Изменённое поле в общем формате истории: значения — строки, [] — не заполнено. */
export interface HistoryChange {
  field: string;
  kind: HistoryValueKind;
  scale?: number;
  lookup?: string;
  /** Нет — состояние до изменения не известно (создание или пропуск редакций). */
  before?: string[];
  after?: string[];
  /** К чему относится изменение внутри события; нет — к самой сущности. */
  subject?: { entity: string; id: string };
}

/** Подпись предмета изменения: вид («Услуга») и название по id; changes — изменения события. */
export type HistorySubjects = Readonly<
  Record<
    string,
    { label: MessageKey; name: (id: string, changes: readonly HistoryChange[]) => ReactNode }
  >
>;

/** Своя подпись значения для поля сущности; undefined — общий формат по виду. */
export type HistoryValueFormat = (
  change: HistoryChange,
  values: string[],
  locale: Locale,
) => string | undefined;

/** Сумма в минимальных единицах со всеми знаками после запятой, без потери точности. */
function formatMinor(amount: string, scale: number, locale: Locale): string {
  if (!/^-?\d+$/.test(amount)) return amount;
  const negative = amount.startsWith('-');
  const digits = amount.replace('-', '').padStart(scale + 1, '0');
  const whole = BigInt(digits.slice(0, digits.length - scale)).toLocaleString(
    locale === 'ru' ? 'ru-RU' : 'en-US',
  );
  const fraction = scale ? (locale === 'ru' ? ',' : '.') + digits.slice(digits.length - scale) : '';
  return `${negative ? '-' : ''}${whole}${fraction}`;
}

function single(change: HistoryChange, value: string, locale: Locale): string {
  switch (change.kind) {
    case 'flag':
      if (change.field === 'archived')
        return translate(locale, value === 'true' ? 'filter.archived' : 'filter.active');
      return translate(locale, value === 'true' ? 'filter.yes' : 'filter.no');
    case 'date':
      try {
        return CalendarDate.fromISO(value).toDisplayString();
      } catch {
        return value;
      }
    case 'number':
      return Number.isSafeInteger(Number(value))
        ? formatScaledNumber(Number(value), change.scale, locale)
        : value;
    case 'money': {
      // Сумма в минимальных единицах и валюта: «150000 RUB».
      const [amount, currency] = value.split(' ');
      const text = formatMinor(amount, change.scale ?? 0, locale);
      return currency ? `${text} ${currency}` : text;
    }
    case 'code':
    case 'set':
      return registryValueLabel(change.field, value, locale) ?? value;
    default:
      return value;
  }
}

/** Текст значения изменения: подписи кодов, даты и числа по виду поля. */
export function historyValueText(
  change: HistoryChange,
  values: string[] | undefined,
  locale: Locale = 'ru',
  format?: HistoryValueFormat,
): string {
  if (values === undefined) return '—';
  const custom = format?.(change, values, locale);
  if (custom !== undefined) return custom;
  if (!values.length) return translate(locale, 'shipment.notSpecified');
  return values
    .map((value) => single(change, value, locale))
    .join(change.kind === 'list' ? '\n' : ', ');
}

/** Состояние «до» известно не у всех полей: создание или пропуск редакций в журнале. */
export function historyBeforeUnknown(changes: HistoryChange[]) {
  return changes.some((change) => change.before === undefined);
}

export function HistoryChanges({
  changes,
  labels,
  session,
  format,
  lookups,
  subjects,
}: {
  changes: HistoryChange[];
  /** Подписи полей сущности; поле без подписи показывается своим именем. */
  labels: Readonly<Record<string, MessageKey>>;
  session: Session;
  format?: HistoryValueFormat;
  /** Показ ссылок по справочнику поля (lookup); сотрудники показываются всегда. */
  lookups?: Readonly<Record<string, (value: string) => ReactNode>>;
  subjects?: HistorySubjects;
}) {
  const { locale, translate: t } = useLocalization();
  const cell = (change: HistoryChange, values: string[] | undefined): ReactNode => {
    if (change.lookup === 'employees' && values?.length)
      return values.map((subject) => (
        <EmployeeName key={subject} subject={subject} session={session} />
      ));
    const lookup = change.lookup ? lookups?.[change.lookup] : undefined;
    if (lookup && values?.length)
      return values.map((value) => <Fragment key={value}>{lookup(value)}</Fragment>);
    return historyValueText(change, values, locale, format);
  };
  return (
    <RecordHistoryDiff
      rows={changes.map((change) => {
        const field = labels[change.field] ? t(labels[change.field]) : change.field;
        const subject = change.subject && subjects?.[change.subject.entity];
        return {
          key: `${change.subject?.entity ?? ''}:${change.subject?.id ?? ''}:${change.field}`,
          label: change.subject ? (
            <>
              {subject ? t(subject.label) : change.subject.entity}{' '}
              {subject ? subject.name(change.subject.id, changes) : change.subject.id}: {field}
            </>
          ) : (
            field
          ),
          before: cell(change, change.before),
          after: cell(change, change.after),
        };
      })}
    />
  );
}
