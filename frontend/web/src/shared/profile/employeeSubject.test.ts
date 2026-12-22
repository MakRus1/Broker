import { beforeEach, expect, it, vi } from 'vitest';
import type { Session } from '../api/session';
import { cachedEmployee, loadEmployee, rememberEmployees } from './employeeDirectory';

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('../api/bff', () => ({ api: list }));

beforeEach(() => {
  list.mockReset();
});

it.each(['', ' ', '\t\n', '\u00a0 \u2003'])(
  'пропускает пустой идентификатор %j без изменения справочника',
  async (subject) => {
    const session = {} as Session;
    const known = { subject: 'a', display_name: 'Анна' };
    rememberEmployees(session, [known]);
    list.mockResolvedValue({ items: [{ ...known, display_name: 'Другое имя' }] });
    expect(await loadEmployee(session, subject, new AbortController().signal)).toBeUndefined();
    expect(list).not.toHaveBeenCalled();
    expect(cachedEmployee(session, 'a')).toBe(known);
    expect(cachedEmployee(session, subject)).toBeUndefined();
  },
);

it('не отправляет отменённый запрос и объединяет одинаковые непустые идентификаторы без обрезки', async () => {
  const session = {} as Session;
  const subject = ' a ';
  const employee = { subject, display_name: 'Анна' };
  list.mockResolvedValue({ items: [employee] });
  const cancelled = new AbortController();
  cancelled.abort();
  expect(await loadEmployee(session, subject, cancelled.signal)).toBeUndefined();
  expect(list).not.toHaveBeenCalled();

  const read = () => loadEmployee(session, subject, new AbortController().signal);
  expect(await Promise.all([read(), read()])).toEqual([employee, employee]);
  expect(list).toHaveBeenCalledTimes(1);
  expect(list.mock.calls[0][2]).toEqual({ subject, limit: 1 });
  expect(cachedEmployee(session, subject)).toBe(employee);
  expect(cachedEmployee(session, 'a')).toBeUndefined();
});
