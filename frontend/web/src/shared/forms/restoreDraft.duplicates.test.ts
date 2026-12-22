import { describe, expect, it, vi } from 'vitest';
import { CalendarDate } from '../dates/CalendarDate';
import { restoreDraft } from './restoreDraft';

describe('restoreDraft with repeated date fields', () => {
  it('restores each non-null date once and preserves the source and other fields', () => {
    const source = Object.freeze({
      start: '2026-11-03',
      end: '2026-11-03',
      optional: null,
      unlistedDate: '2026-11-04',
      details: { amount: '123,45' },
    });
    type RestoredDraft = Omit<typeof source, 'start' | 'end'> & {
      start: CalendarDate;
      end: CalendarDate;
    };
    const expected = restoreDraft<RestoredDraft>(source, ['start', 'optional', 'end']);
    const parse = vi.spyOn(CalendarDate, 'fromISO');

    try {
      const restored = restoreDraft<RestoredDraft>(source, [
        'start',
        'optional',
        'end',
        'start',
        'end',
        'optional',
      ]);

      expect(restored).toEqual(expected);
      expect(parse.mock.calls).toEqual([['2026-11-03'], ['2026-11-03']]);
      expect(restored.start.toDisplayString()).toBe('03.11.2026');
      expect(restored.end.toDisplayString()).toBe('03.11.2026');
      expect(restored.optional).toBeNull();
      expect(restored.unlistedDate).toBe('2026-11-04');
      expect(restored.details).toBe(source.details);
      expect(source).toEqual({
        start: '2026-11-03',
        end: '2026-11-03',
        optional: null,
        unlistedDate: '2026-11-04',
        details: { amount: '123,45' },
      });
    } finally {
      parse.mockRestore();
    }
  });

  it('still rejects malformed and missing dates when fields repeat', () => {
    const fields = ['start', 'start', 'end', 'end'];

    expect(() => restoreDraft({ start: '2026-11-03', end: '2026-02-30' }, fields)).toThrow();
    expect(() => restoreDraft({ start: '2026-11-03' }, fields)).toThrow('Invalid draft date');
  });
});
