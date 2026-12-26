import { describe, expect, it } from 'vitest';
import { nextActionDue } from './nextActionDue';

describe('next action calendar dates', () => {
  it('rejects dates that do not exist instead of rolling them into another month', () => {
    const now = new Date(2026, 1, 28);
    for (const date of ['2026-02-29', '2026-02-30', '2026-13-01']) {
      expect(nextActionDue(date, now)).toBeUndefined();
    }
    expect(nextActionDue('2026-04-31', new Date(2026, 3, 30))).toBeUndefined();
  });

  it('accepts leap days and preserves the status boundaries', () => {
    const now = new Date(2024, 1, 28, 23, 59);
    expect(nextActionDue('2024-02-27', now)).toBe('overdue');
    expect(nextActionDue('2024-02-28', now)).toBe('today');
    expect(nextActionDue('2024-02-29', now)).toBe('soon');
    expect(nextActionDue('2024-03-02', now)).toBe('soon');
    expect(nextActionDue('2024-03-03', now)).toBeUndefined();
  });
});
