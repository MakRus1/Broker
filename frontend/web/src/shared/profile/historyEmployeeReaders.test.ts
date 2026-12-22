import { beforeEach, expect, it, vi } from 'vitest';
import type { Session } from '../api/session';
import {
  cachedEmployee,
  createHistoryLoader,
  type Employee,
  loadEmployee,
  rememberEmployees,
} from './employeeDirectory';

const { list } = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('../api/bff', () => ({ api: list }));

beforeEach(() => {
  list.mockReset();
});

const anna = { subject: 'a', display_name: 'Анна' };
const boris = { subject: 'b', display_name: 'Борис' };
const updated = { subject: 'a', display_name: 'Анна Петрова' };

// Сеть не реагирует на отмену. Ответом управляет только тест.
function nextResponse() {
  let resolve!: (value: { items: Employee[] }) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<{ items: Employee[] }>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  list.mockReturnValueOnce(promise);
  return { resolve, reject };
}

function networkSignal(index: number) {
  return list.mock.calls[index][3] as AbortSignal;
}

it('завершает массовую отмену до ответа и сохраняет запросы обоих авторов для открытых строк', async () => {
  const history = createHistoryLoader({} as Session);
  const a = nextResponse();
  const b = nextResponse();
  const rows = Array.from({ length: 128 }, () => new AbortController());
  const closed = rows.map((row, i) => history(i % 2 === 0 ? 'a' : 'b', row.signal));
  const open = new AbortController().signal;
  const first = history('a', open);
  const second = history('b', open);
  const third = history('b', open);
  expect(list).toHaveBeenCalledTimes(2);

  rows.forEach((row) => row.abort());
  expect(await Promise.all(closed)).toEqual(Array(rows.length).fill(undefined));
  expect(networkSignal(0).aborted).toBe(false);
  expect(networkSignal(1).aborted).toBe(false);
  const joined = history('a', open);
  expect(list).toHaveBeenCalledTimes(2);

  const error = new Error('Справочник недоступен');
  const failures = Promise.all([
    expect(second).rejects.toBe(error),
    expect(third).rejects.toBe(error),
  ]);
  b.reject(error);
  await failures;
  a.resolve({ items: [anna] });
  expect(await Promise.all([first, joined])).toEqual([anna, anna]);
  list.mockResolvedValueOnce({ items: [boris] });
  expect(await history('b', open)).toEqual(boris);
  expect(await history('a', open)).toEqual(anna);
  expect(list).toHaveBeenCalledTimes(3);
});

it('отменяет сеть после последней строки и игнорирует старый ответ при повторном открытии', async () => {
  const session = {} as Session;
  rememberEmployees(session, [anna]);
  const history = createHistoryLoader(session);
  const old = nextResponse();
  const fresh = nextResponse();
  const rows = Array.from({ length: 64 }, () => new AbortController());
  const closed = rows.map((row) => history('a', row.signal));
  rows.slice(1).forEach((row) => row.abort());
  expect(networkSignal(0).aborted).toBe(false);
  rows[0].abort();
  expect(networkSignal(0).aborted).toBe(true);
  const signal = new AbortController().signal;
  const reopened = history('a', signal);
  expect(list).toHaveBeenCalledTimes(2);
  expect(await Promise.all(closed)).toEqual(Array(rows.length).fill(undefined));

  old.resolve({ items: [{ subject: 'a', display_name: 'Старое имя' }, boris] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(cachedEmployee(session, 'a')).toEqual(anna);
  expect(cachedEmployee(session, 'b')).toBeUndefined();
  const joined = history('a', signal);
  expect(list).toHaveBeenCalledTimes(2);
  expect(networkSignal(1).aborted).toBe(false);
  fresh.resolve({ items: [updated] });
  expect(await Promise.all([reopened, joined])).toEqual([updated, updated]);
  expect(await history('a', signal)).toEqual(updated);
  expect(list).toHaveBeenCalledTimes(2);
});

it('обрабатывает поздний отказ после ухода всех строк и не прерывает новый запрос', async () => {
  const history = createHistoryLoader({} as Session);
  const old = nextResponse();
  const fresh = nextResponse();
  const row = new AbortController();
  const closed = history('a', row.signal);
  row.abort();
  expect(await closed).toBeUndefined();
  expect(networkSignal(0).aborted).toBe(true);
  const signal = new AbortController().signal;
  const reopened = history('a', signal);
  old.reject(new Error('Поздний отказ'));
  await new Promise((resolve) => setTimeout(resolve, 0));
  const joined = history('a', signal);
  expect(list).toHaveBeenCalledTimes(2);
  fresh.resolve({ items: [anna] });
  expect(await Promise.all([reopened, joined])).toEqual([anna, anna]);
});

it('не загружает пустого автора и отменённую строку, запоминает отсутствие автора', async () => {
  const history = createHistoryLoader({} as Session);
  const cancelled = new AbortController();
  cancelled.abort();
  const signal = new AbortController().signal;
  expect(await history('a', cancelled.signal)).toBeUndefined();
  expect(await history('', signal)).toBeUndefined();
  expect(await history('  ', signal)).toBeUndefined();
  expect(list).not.toHaveBeenCalled();
  list.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ items: [anna] });
  expect(await history('b', signal)).toBeUndefined();
  expect(await history('b', signal)).toBeUndefined();
  expect(await history('a', signal)).toEqual(anna);
  expect(await history('a', cancelled.signal)).toBeUndefined();
  expect(list).toHaveBeenCalledTimes(2);
});

it('отмена в одной истории не затрагивает другую историю, сессию и прямую загрузку', async () => {
  const session = {} as Session;
  const another = {} as Session;
  const history = createHistoryLoader(session);
  const otherHistory = createHistoryLoader(session);
  const separate = createHistoryLoader(another);
  const old = nextResponse();
  const other = nextResponse();
  const independent = nextResponse();
  const direct = nextResponse();
  const row = new AbortController();
  const signal = new AbortController().signal;
  const closed = history('a', row.signal);
  const open = otherHistory('a', signal);
  const isolated = separate('a', signal);
  const field = loadEmployee(session, 'a', signal);
  expect(list).toHaveBeenCalledTimes(4);
  row.abort();
  expect(await closed).toBeUndefined();
  expect(networkSignal(0).aborted).toBe(true);
  for (const index of [1, 2, 3]) expect(networkSignal(index).aborted).toBe(false);
  other.resolve({ items: [anna] });
  independent.resolve({ items: [anna] });
  expect(await Promise.all([open, isolated])).toEqual([anna, anna]);
  direct.resolve({ items: [updated] });
  expect(await field).toEqual(updated);
  old.resolve({ items: [anna] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(await otherHistory('a', signal)).toEqual(updated);
  expect(await separate('a', signal)).toEqual(anna);
  expect(cachedEmployee(session, 'a')).toEqual(updated);
  expect(cachedEmployee(another, 'a')).toEqual(anna);
  expect(list).toHaveBeenCalledTimes(4);
});
