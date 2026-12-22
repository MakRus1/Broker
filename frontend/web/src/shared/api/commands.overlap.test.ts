import { afterEach, describe, expect, it, vi } from 'vitest';
import { Commands } from './commands';
import type { Session } from './session';

const session = {} as Session;
const path = '/api/v1/shipments/create';

function draft(revision: number, quantity = 2) {
  return {
    expected_revision: revision,
    expected_plan_revision: revision + 10,
    cargo: { lines: [{ quantity }] },
  };
}

function mockRequests() {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  const raw = (index: number) => String(fetchMock.mock.calls[index]![1]?.body);
  const body = (index: number) => JSON.parse(raw(index));
  return { fetchMock, raw, body };
}

function deferredResponse() {
  let resolve!: (response: Response) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<Response>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

afterEach(() => vi.unstubAllGlobals());

describe.each(['send', 'prepareChecked'])('%s', (method) => {
  function submit(commands: Commands, revision: number, target = path, quantity = 2) {
    const form = draft(revision, quantity);
    if (method === 'send') return commands.send(target, session, form);
    const execute = commands.prepareChecked(target, session, form, (candidate) => candidate);
    return execute!();
  }

  it.each([200, 409, 503])('повтор после ответа %i на актуальную команду', async (status) => {
    const commands = new Commands();
    const { fetchMock, raw, body } = mockRequests();
    fetchMock.mockResolvedValueOnce(new Response('{}', { status }));

    const first = submit(commands, 1);
    if (status === 200) await expect(first).resolves.toEqual({});
    else await expect(first).rejects.toMatchObject({ status });
    expect(body(0)).toMatchObject(draft(1));
    expect(body(0).idempotency_key).toEqual(expect.any(String));

    await submit(commands, 2);
    if (status === 503) {
      expect(raw(1)).toBe(raw(0));
      expect(body(1).idempotency_key).toBe(body(0).idempotency_key);
      expect(body(1)).toMatchObject(draft(1));
    } else {
      expect(body(1)).toMatchObject(draft(2));
      expect(body(1).idempotency_key).toEqual(expect.any(String));
      expect(body(1).idempotency_key).not.toBe(body(0).idempotency_key);
    }
  });

  it.each(['намерение', 'путь'])('изолирует команды, если меняется %s', async (difference) => {
    const commands = new Commands();
    const { fetchMock, raw, body } = mockRequests();
    const pending = deferredResponse();
    fetchMock.mockImplementationOnce(() => pending.promise);
    const target = difference === 'путь' ? '/api/v1/shipments/save' : path;
    const quantity = difference === 'намерение' ? 5 : 2;

    const first = submit(commands, 1);
    await submit(commands, 2, target, quantity);
    expect(fetchMock.mock.calls[0]![0]).toBe(path);
    expect(fetchMock.mock.calls[1]![0]).toBe(target);
    expect(body(0)).toMatchObject(draft(1));
    expect(body(1)).toMatchObject(draft(2, quantity));
    expect(body(0).idempotency_key).toEqual(expect.any(String));
    expect(body(1).idempotency_key).toEqual(expect.any(String));
    expect(body(1).idempotency_key).not.toBe(body(0).idempotency_key);

    await submit(commands, 3);
    expect(fetchMock.mock.calls[2]![0]).toBe(path);
    expect(raw(2)).toBe(raw(0));
    expect(body(2).idempotency_key).toBe(body(0).idempotency_key);
    pending.resolve(new Response('{}'));
    await expect(first).resolves.toEqual({});
  });

  describe.each([200, 409])('поздний ответ %i', (status) => {
    it.each(['до', 'после'])('%s обрыва связи сохраняет новую команду', async (order) => {
      const commands = new Commands();
      const old = deferredResponse();
      const current = deferredResponse();
      const { fetchMock, raw, body } = mockRequests();
      fetchMock
        .mockImplementationOnce(() => old.promise)
        .mockResolvedValueOnce(new Response('{}'))
        .mockImplementationOnce(() => current.promise);

      const first = submit(commands, 1);
      await submit(commands, 2);
      expect(raw(1)).toBe(raw(0));

      const next = submit(commands, 3);
      expect(body(2)).toMatchObject(draft(3));
      expect(body(2).idempotency_key).toEqual(expect.any(String));
      expect(body(2).idempotency_key).not.toBe(body(0).idempotency_key);

      async function finishOld() {
        old.resolve(new Response('{}', { status }));
        if (status === 200) await expect(first).resolves.toEqual({});
        else await expect(first).rejects.toMatchObject({ status });
      }

      if (order === 'до') await finishOld();
      current.reject(new TypeError('Обрыв связи'));
      await expect(next).rejects.toThrow('Обрыв связи');
      if (order === 'после') await finishOld();

      await submit(commands, 4);
      expect(raw(3)).toBe(raw(2));
      expect(body(3).idempotency_key).toBe(body(2).idempotency_key);
      expect(body(3)).toMatchObject(draft(3));
    });
  });
});

it('prepareChecked отклоняет форму без отправки и сохранения', async () => {
  const commands = new Commands();
  const { fetchMock, body } = mockRequests();
  const rejected = commands.prepareChecked(path, session, draft(1), () => undefined);
  expect(rejected).toBeUndefined();
  expect(fetchMock).not.toHaveBeenCalled();

  await commands.send(path, session, draft(2));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(body(0)).toMatchObject(draft(2));
});

it('prepareChecked отправляет изменённого кандидата только при вызове функции', async () => {
  const commands = new Commands();
  const { fetchMock, body } = mockRequests();
  const execute = commands.prepareChecked(path, session, draft(1), (candidate) => ({
    ...candidate,
    cargo: { lines: [{ quantity: 7 }] },
    confirmed: true,
  }));
  expect(execute).toEqual(expect.any(Function));
  expect(fetchMock).not.toHaveBeenCalled();

  await execute!();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(body(0)).toEqual({
    ...draft(1, 7),
    confirmed: true,
    idempotency_key: expect.any(String),
  });
});
