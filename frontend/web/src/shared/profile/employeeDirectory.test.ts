import { describe, expect, it, vi } from 'vitest';
import type { Session } from '../api/session';
import { api } from '../api/bff';
import {
  cachedEmployee,
  createHistoryLoader,
  loadEmployee,
  rememberEmployees,
} from './employeeDirectory';

vi.mock('../api/bff', () => ({ api: vi.fn() }));
const session = (): Session => ({
  actor: 'author',
  subject: 'author',
  organization_id: 'org',
  display_name: 'author',
  csrf_token: '',
  permissions: [],
});
const employee = { subject: 'employee', display_name: 'Employee', username: 'login' };

describe('employee captions', () => {
  it('isolates captions between sessions', () => {
    const first = session();
    const second = session();
    rememberEmployees(first, [employee]);
    expect(cachedEmployee(first, employee.subject)).toEqual(employee);
    expect(cachedEmployee(second, employee.subject)).toBeUndefined();
  });
  it('refreshes a cached caption from the directory', async () => {
    const current = session();
    rememberEmployees(current, [employee]);
    const changed = { ...employee, display_name: 'Updated' };
    vi.mocked(api).mockResolvedValueOnce({ items: [changed] });
    await loadEmployee(current, employee.subject, new AbortController().signal);
    expect(cachedEmployee(current, employee.subject)).toEqual(changed);
  });
  it('does not cache an aborted response', async () => {
    const current = session();
    const controller = new AbortController();
    vi.mocked(api).mockResolvedValueOnce({ items: [employee] });
    controller.abort();
    await loadEmployee(current, employee.subject, controller.signal);
    expect(cachedEmployee(current, employee.subject)).toBeUndefined();
  });
});

describe('Загрузка авторов истории', () => {
  const signal = () => new AbortController().signal;

  it('делит запрос между строками и использует справочник на следующей странице', async () => {
    const load = createHistoryLoader(session());
    vi.mocked(api)
      .mockReset()
      .mockResolvedValue({ items: [employee] });
    const first = new AbortController();
    const cancelled = load(employee.subject, first.signal);
    const active = load(employee.subject, signal());
    first.abort();
    expect(vi.mocked(api).mock.calls[0][3]?.aborted).toBe(false);
    expect(await cancelled).toBeUndefined();
    expect(await active).toEqual(employee);
    expect(await load(employee.subject, signal())).toEqual(employee);
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('при обновлении истории один раз перечитывает автора с новым логином', async () => {
    const current = session();
    const updated = { ...employee, username: 'new-login' };
    vi.mocked(api)
      .mockReset()
      .mockResolvedValueOnce({ items: [employee] })
      .mockResolvedValueOnce({ items: [updated] });
    const first = createHistoryLoader(current);
    expect(await first(employee.subject, signal())).toEqual(employee);
    const refresh = createHistoryLoader(current);
    expect(await refresh(employee.subject, signal())).toEqual(updated);
    expect(await refresh(employee.subject, signal())).toEqual(updated);
    expect(api).toHaveBeenCalledTimes(2);
  });

  it('отменяет последний запрос и игнорирует его запоздалый ответ', async () => {
    const current = session();
    const load = createHistoryLoader(current);
    vi.mocked(api)
      .mockReset()
      .mockResolvedValueOnce({ items: [employee] });
    const first = new AbortController();
    const old = load(employee.subject, first.signal);
    first.abort();
    expect(vi.mocked(api).mock.calls[0][3]?.aborted).toBe(true);
    vi.mocked(api).mockResolvedValueOnce({ items: [] });
    const next = load(employee.subject, signal());
    expect(await old).toBeUndefined();
    expect(await next).toBeUndefined();
    expect(cachedEmployee(current, employee.subject)).toBeUndefined();
    expect(api).toHaveBeenCalledTimes(2);
  });

  it('пропускает пустого автора и запоминает отсутствие сотрудника только в истории', async () => {
    const current = session();
    const load = createHistoryLoader(current);
    vi.mocked(api).mockReset().mockResolvedValue({ items: [] });
    expect(await load('', signal())).toBeUndefined();
    expect(api).toHaveBeenCalledTimes(0);
    expect(await load('unknown', signal())).toBeUndefined();
    expect(await load('unknown', signal())).toBeUndefined();
    expect(api).toHaveBeenCalledTimes(1);
    await createHistoryLoader(current)('unknown', signal());
    expect(api).toHaveBeenCalledTimes(2);
  });

  it('повторяет поиск после ошибки и разделяет сессии', async () => {
    const load = createHistoryLoader(session());
    vi.mocked(api).mockReset().mockRejectedValueOnce(new Error('offline'));
    await expect(load(employee.subject, signal())).rejects.toThrow('offline');
    vi.mocked(api)
      .mockResolvedValueOnce({ items: [employee] })
      .mockResolvedValueOnce({ items: [] });
    const other = createHistoryLoader(session());
    const results = await Promise.all([
      load(employee.subject, signal()),
      other(employee.subject, signal()),
    ]);
    expect(results).toEqual([employee, undefined]);
    expect(api).toHaveBeenCalledTimes(3);
  });
});
