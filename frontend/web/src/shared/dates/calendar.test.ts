import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetModules();
});

it('повторно использует форматирование и учитывает московскую полночь и смену года', async () => {
  vi.resetModules();
  const formatter = vi.spyOn(Intl, 'DateTimeFormat');
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T20:59:59Z'));
  const { businessDate, localDate } = await import('./calendar');
  const initialCalls = formatter.mock.calls.length;
  expect(initialCalls).toBe(1);
  expect(formatter).toHaveBeenCalledWith(
    'en-CA',
    expect.objectContaining({ timeZone: 'Europe/Moscow' }),
  );
  expect(businessDate()).toBe('2026-12-31');
  vi.setSystemTime(new Date('2026-12-31T21:00:00Z'));
  expect(businessDate()).toBe('2027-01-01');

  // Имитируем локальный часовой пояс UTC независимо от часового пояса потока Vitest.
  vi.spyOn(Date.prototype, 'getFullYear').mockImplementation(function (this: Date) {
    return this.getUTCFullYear();
  });
  vi.spyOn(Date.prototype, 'getMonth').mockImplementation(function (this: Date) {
    return this.getUTCMonth();
  });
  vi.spyOn(Date.prototype, 'getDate').mockImplementation(function (this: Date) {
    return this.getUTCDate();
  });
  expect(localDate()).toBe('2026-12-31');
  for (let i = 0; i < 10; i += 1) {
    expect(businessDate()).toBe('2027-01-01');
  }
  expect(formatter).toHaveBeenCalledTimes(initialCalls);
});
