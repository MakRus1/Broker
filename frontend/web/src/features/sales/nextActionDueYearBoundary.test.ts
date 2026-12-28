import { describe, expect, it } from 'vitest';
import { nextActionDue } from './nextActionDue';

describe('next action year boundaries', () => {
  it('rejects year zero and accepts the earliest calendar year', () => {
    const now = new Date(2026, 11, 31, 12);
    expect(nextActionDue('0000-01-01', now)).toBeUndefined();
    expect(nextActionDue('0000-02-29', now)).toBeUndefined();
    expect(nextActionDue('0001-01-01', now)).toBe('overdue');
  });

  it('rejects impossible dates and preserves status boundaries across years', () => {
    const now = new Date(2026, 11, 31, 23, 59);
    expect(nextActionDue('2026-02-29', now)).toBeUndefined();
    expect(nextActionDue('2027-02-30', now)).toBeUndefined();
    expect(nextActionDue('2026-12-30', now)).toBe('overdue');
    expect(nextActionDue('2026-12-31', now)).toBe('today');
    expect(nextActionDue('2027-01-03', now)).toBe('soon');
    expect(nextActionDue('2027-01-04', now)).toBeUndefined();
  });
});
