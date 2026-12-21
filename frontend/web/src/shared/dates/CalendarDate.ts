import type { IsoDate } from '../api/generated/bff';
import { parseDateInput } from './dateText';

// Календарный день без времени и часового пояса. В JSON остаётся YYYY-MM-DD.
export class CalendarDate {
  private constructor(
    readonly year: number,
    readonly month: number,
    readonly day: number,
  ) {}

  static fromISO(value: string): CalendarDate {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || parseDateInput(value) === undefined)
      throw new Error('Некорректная календарная дата');
    const [year, month, day] = value.split('-').map(Number);
    return new CalendarDate(year, month, day);
  }

  addDays(days: number): CalendarDate {
    if (!Number.isSafeInteger(days)) throw new Error('Некорректное количество дней');
    const value = new Date(0);
    value.setUTCFullYear(this.year, this.month - 1, this.day);
    value.setUTCDate(value.getUTCDate() + days);
    const year = value.getUTCFullYear();
    if (!Number.isFinite(year) || year < 1 || year > 9999)
      throw new Error('Некорректная календарная дата');
    return new CalendarDate(year, value.getUTCMonth() + 1, value.getUTCDate());
  }

  toString(): string {
    return `${String(this.year).padStart(4, '0')}-${String(this.month).padStart(2, '0')}-${String(this.day).padStart(2, '0')}`;
  }

  /** Значение для поля format: date в запросе к BFF. */
  toIso(): IsoDate {
    return this.toString() as IsoDate;
  }

  toDisplayString(): string {
    return `${String(this.day).padStart(2, '0')}.${String(this.month).padStart(2, '0')}.${String(this.year).padStart(4, '0')}`;
  }

  toJSON(): string {
    return this.toString();
  }
}
