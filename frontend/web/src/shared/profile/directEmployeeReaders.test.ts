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

const employee = { subject: 'a', display_name: 'Иванова Анна' };
const updated = { subject: 'a', display_name: 'Петрова Анна' };
const other = { subject: 'b', display_name: 'Смирнов Борис' };

function nextResponse() {
  let resolve!: (value: { items: Employee[] }) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<{ items: Employee[] }>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  list.mockReturnValueOnce(promise);
  return { resolve, reject, promise };
}

function load(session: Session, subject = 'a', controller = new AbortController()) {
  return loadEmployee(session, subject, controller.signal);
}

it('объединяет только одновременные обращения и обновляет ранее найденное имя', async () => {
  const session = {} as Session;
  const response = nextResponse();
  const first = load(session);
  const second = load(session);
  expect(list).toHaveBeenCalledTimes(1);
  expect(list).toHaveBeenCalledWith(
    '/api/organizations/employees/list',
    session,
    { subject: 'a', limit: 1 },
    expect.any(AbortSignal),
  );
  response.resolve({ items: [other, employee] });
  expect(await Promise.all([first, second])).toEqual([employee, employee]);
  expect(cachedEmployee(session, 'b')).toEqual(other);
  list.mockResolvedValueOnce({ items: [updated] });
  expect(await load(session)).toEqual(updated);
  expect(cachedEmployee(session, 'a')).toEqual(updated);
  expect(list).toHaveBeenCalledTimes(2);
});

it('пропускает пробельный subject в прямом запросе и истории, сохраняя непустой subject', async () => {
  const session = {} as Session;
  const signal = new AbortController().signal;
  list.mockResolvedValueOnce({ items: [] });
  expect(await loadEmployee(session, ' ', signal)).toBeUndefined();
  expect(list).not.toHaveBeenCalled();
  expect(await loadEmployee(session, ' a ', signal)).toBeUndefined();
  expect(list).toHaveBeenCalledTimes(1);
  expect(list).toHaveBeenCalledWith(
    '/api/organizations/employees/list',
    session,
    { subject: ' a ', limit: 1 },
    expect.any(AbortSignal),
  );
  const history = createHistoryLoader(session);
  expect(await history(' ', signal)).toBeUndefined();
  expect(list).toHaveBeenCalledTimes(1);
});

it('разделяет сотрудников и разные объекты сессий с одинаковым содержимым', async () => {
  const session = {} as Session;
  const another = {} as Session;
  const a = nextResponse();
  const b = nextResponse();
  const separate = nextResponse();
  const results = [load(session), load(session, 'b'), load(another)];
  expect(list).toHaveBeenCalledTimes(3);
  expect(list.mock.calls[0][1]).toBe(session);
  expect(list.mock.calls[2][1]).toBe(another);
  separate.resolve({ items: [updated] });
  b.resolve({ items: [other] });
  a.resolve({ items: [employee] });
  expect(await Promise.all(results)).toEqual([employee, other, updated]);
  expect(cachedEmployee(session, 'a')).toEqual(employee);
  expect(cachedEmployee(another, 'a')).toEqual(updated);
  expect(cachedEmployee(another, 'b')).toBeUndefined();
});

it('после отсутствия записи повторно обращается к справочнику', async () => {
  const session = {} as Session;
  list.mockResolvedValueOnce({ items: [] }).mockResolvedValueOnce({ items: [employee] });
  expect(await Promise.all([load(session), load(session)])).toEqual([undefined, undefined]);
  expect(await load(session)).toEqual(employee);
  expect(list).toHaveBeenCalledTimes(2);
});

it('отмена одного ожидания сохраняет запрос для остальных', async () => {
  const session = {} as Session;
  const controller = new AbortController();
  const response = nextResponse();
  const first = load(session, 'a', controller);
  const second = load(session);
  const signal = list.mock.calls[0][3] as AbortSignal;
  controller.abort();
  expect(await first).toBeUndefined();
  expect(signal.aborted).toBe(false);
  const third = load(session);
  response.resolve({ items: [employee] });
  expect(await Promise.all([second, third])).toEqual([employee, employee]);
  expect(list).toHaveBeenCalledTimes(1);
  expect(cachedEmployee(session, 'a')).toEqual(employee);
});

it('передаёт ошибку всем активным получателям и допускает повторную загрузку', async () => {
  const session = {} as Session;
  const response = nextResponse();
  const controller = new AbortController();
  const cancelled = load(session, 'a', controller);
  const first = load(session);
  const second = load(session);
  controller.abort();
  const error = new Error('Справочник недоступен');
  response.reject(error);
  expect(await cancelled).toBeUndefined();
  await expect(first).rejects.toBe(error);
  await expect(second).rejects.toBe(error);
  expect(cachedEmployee(session, 'a')).toBeUndefined();
  list.mockResolvedValueOnce({ items: [employee] });
  expect(await load(session)).toEqual(employee);
  expect(list).toHaveBeenCalledTimes(2);
});

it('после отмены всех ожиданий поздний ответ не затрагивает новый запрос', async () => {
  const session = {} as Session;
  rememberEmployees(session, [employee]);
  const old = nextResponse();
  const current = nextResponse();
  const a = new AbortController();
  const b = new AbortController();
  const first = load(session, 'a', a);
  const second = load(session, 'a', b);
  const signal = list.mock.calls[0][3] as AbortSignal;
  a.abort();
  expect(signal.aborted).toBe(false);
  b.abort();
  expect(signal.aborted).toBe(true);
  const fresh = load(session);
  expect(list).toHaveBeenCalledTimes(2);
  old.resolve({ items: [{ subject: 'a', display_name: 'Устаревшее имя' }, other] });
  await old.promise;
  expect(await Promise.all([first, second])).toEqual([undefined, undefined]);
  expect(cachedEmployee(session, 'a')).toEqual(employee);
  expect(cachedEmployee(session, 'b')).toBeUndefined();
  const joined = load(session);
  expect(list).toHaveBeenCalledTimes(2);
  current.resolve({ items: [updated] });
  expect(await Promise.all([fresh, joined])).toEqual([updated, updated]);
  expect(cachedEmployee(session, 'a')).toEqual(updated);
});

it('уже отменённое ожидание не начинает запрос', async () => {
  const controller = new AbortController();
  controller.abort();
  expect(await load({} as Session, 'a', controller)).toBeUndefined();
  expect(list).not.toHaveBeenCalled();
});

it('сохраняет независимое обновление каждой истории и прямых запросов', async () => {
  const session = {} as Session;
  const history = createHistoryLoader(session);
  const another = createHistoryLoader(session);
  const signal = new AbortController().signal;
  const direct = nextResponse();
  const original = nextResponse();
  const separate = nextResponse();
  const field = load(session);
  const row = history('a', signal);
  const duplicate = history('a', signal);
  const otherRow = another('a', signal);
  expect(list).toHaveBeenCalledTimes(3);
  original.resolve({ items: [employee] });
  expect(await Promise.all([row, duplicate])).toEqual([employee, employee]);
  separate.resolve({ items: [employee] });
  expect(await otherRow).toEqual(employee);
  direct.resolve({ items: [updated] });
  expect(await field).toEqual(updated);
  expect(await history('a', signal)).toEqual(updated);
  expect(await another('a', signal)).toEqual(updated);
  expect(list).toHaveBeenCalledTimes(3);
  list.mockResolvedValueOnce({ items: [employee] });
  expect(await load(session)).toEqual(employee);
  expect(list).toHaveBeenCalledTimes(4);
});

it('история повторяет запрос после ошибки и запоминает успешный пустой ответ', async () => {
  const history = createHistoryLoader({} as Session);
  const signal = new AbortController().signal;
  const error = new Error('Ошибка загрузки');
  list.mockRejectedValueOnce(error).mockResolvedValueOnce({ items: [] });
  await expect(history('a', signal)).rejects.toBe(error);
  expect(await history('a', signal)).toBeUndefined();
  expect(await history('a', signal)).toBeUndefined();
  expect(list).toHaveBeenCalledTimes(2);
});
