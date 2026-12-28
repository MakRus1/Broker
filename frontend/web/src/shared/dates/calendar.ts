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
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return '—';
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]) return '—';
  return `${dayText}.${monthText}.${yearText}`;
}
export function businessDate(): IsoDate {
  const parts = businessDateFormatter.formatToParts(new Date());
  const value = (key: string) => parts.find((part) => part.type === key)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}` as IsoDate;
}

/** Календарный день из локальной даты со временем вида YYYY-MM-DDTHH:mm. */
export function isoDatePart(dateTime: string): IsoDate {
  if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(dateTime))
    throw new Error('Некорректная локальная дата со временем');
  return isoDate(dateTime.slice(0, 10));
}

/** Проверенная календарная дата из строки YYYY-MM-DD; некорректная строка — ошибка. */
export function isoDate(text: string): IsoDate {
  return CalendarDate.fromISO(text).toIso();
}
