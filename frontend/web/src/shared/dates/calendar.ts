import type { IsoDate } from '../api/bff';
import { CalendarDate } from './CalendarDate';

const businessDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function localDate(): IsoDate {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` as IsoDate;
}
export function calendarDate(value?: string) {
  return value ? value.split('-').reverse().join('.') : '—';
}
export function businessDate(): IsoDate {
  const parts = businessDateFormatter.formatToParts(new Date());
  const value = (key: string) => parts.find((part) => part.type === key)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}` as IsoDate;
}

/** Календарный день из локальной даты со временем вида YYYY-MM-DDTHH:mm. */
export function isoDatePart(dateTime: string): IsoDate {
  return CalendarDate.fromISO(dateTime.slice(0, 10)).toIso();
}

/** Проверенная календарная дата из строки YYYY-MM-DD; некорректная строка — ошибка. */
export function isoDate(text: string): IsoDate {
  return CalendarDate.fromISO(text).toIso();
}
