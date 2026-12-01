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
  'text' | 'code' | 'ref' | 'date' | 'number' | 'flag' | 'set' | 'list';

/** Изменённое поле в общем формате истории: значения — строки, [] — не заполнено. */
export interface HistoryChange {
  field: string;
  kind: HistoryValueKind;
  scale?: number;
  lookup?: string;
  /** Нет — состояние до изменения не известно (создание или пропуск редакций). */
  before?: string[];
  after?: string[];
}

/** Своя подпись значения для поля сущности; undefined — общий формат по виду. */
export type HistoryValueFormat = (
  change: HistoryChange,
  values: string[],
  locale: Locale,
) => string | undefined;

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
}: {
  changes: HistoryChange[];
  /** Подписи полей сущности; поле без подписи показывается своим именем. */
  labels: Readonly<Record<string, MessageKey>>;
  session: Session;
  format?: HistoryValueFormat;
  /** Показ ссылок по справочнику поля (lookup); сотрудники показываются всегда. */
  lookups?: Readonly<Record<string, (value: string) => ReactNode>>;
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
      rows={changes.map((change) => ({
        key: change.field,
        label: labels[change.field] ? t(labels[change.field]) : change.field,
        before: cell(change, change.before),
        after: cell(change, change.after),
      }))}
    />
  );
}
