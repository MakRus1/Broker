import { expect, it, vi } from 'vitest';
import type { Session } from '../api/session';
import { cachedEmployee, rememberEmployees } from './employeeDirectory';

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('../api/bff', () => ({ api: list }));

it('сохраняет только сотрудников с непустыми идентификаторами из смешанного списка', () => {
  const session = {} as Session;
  const subjects = ['', ' ', '\t', '\u00a0', '\t\u00a0 '];
  const employee = { subject: 'a', display_name: 'Анна' };

  rememberEmployees(session, [
    ...subjects.map((subject) => ({ subject, display_name: 'Без идентификатора' })),
    employee,
  ]);

  for (const subject of subjects) expect(cachedEmployee(session, subject)).toBeUndefined();
  expect(cachedEmployee(session, 'a')).toBe(employee);
  expect(list).not.toHaveBeenCalled();
});

it('сравнивает ключи дословно и обновляет записи независимо для каждой сессии', () => {
  const first = {} as Session;
  const second = {} as Session;
  const original = { subject: 'a', display_name: 'Анна' };
  const spaced = { subject: ' a ', display_name: 'Борис' };
  const otherSession = { subject: 'a', display_name: 'Вера' };
  const updated = { subject: 'a', display_name: 'Галина' };

  rememberEmployees(first, [original, spaced]);
  expect(cachedEmployee(first, 'a')).toBe(original);
  expect(cachedEmployee(first, ' a ')).toBe(spaced);
  rememberEmployees(second, [otherSession]);
  rememberEmployees(first, [updated]);

  expect(cachedEmployee(first, 'a')).toBe(updated);
  expect(cachedEmployee(first, ' a ')).toBe(spaced);
  expect(cachedEmployee(second, 'a')).toBe(otherSession);
  expect(cachedEmployee(second, ' a ')).toBeUndefined();
  expect(list).not.toHaveBeenCalled();
});
