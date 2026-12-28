import { describe, expect, it } from 'vitest';
import { formatDate } from './transportation';

describe('formatDate', () => {
  it('возвращает прочерк для отсутствующей и некорректной даты в обеих локалях', () => {
    for (const locale of ['ru', 'en'] as const) {
      expect(formatDate(undefined, locale)).toBe('—');
      expect(formatDate('', locale)).toBe('—');
      expect(formatDate('not-a-date', locale)).toBe('—');
      expect(formatDate('   ', locale)).toBe('—');
    }
  });

  it('сохраняет форматирование корректных дат, включая начало эпохи', () => {
    for (const locale of ['ru', 'en'] as const) {
      for (const value of ['1970-01-01T00:00:00Z', '2024-06-15T12:34:00Z']) {
        expect(formatDate(value, locale)).toBe(
          new Date(value).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }),
        );
      }
    }
  });
});
