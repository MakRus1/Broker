import { afterEach, describe, expect, it, vi } from 'vitest';
import { Commands } from './commands';
import type { Session } from './session';

const session = {} as Session;
const path = '/api/v1/shipments/create';

function draft(revision: number) {
  return {
    expected_revision: revision,
    expected_plan_revision: revision + 10,
    cargo: { lines: [{ quantity: 2 }], labels: ['А'] },
  };
}

function mockRequests() {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => new Response('{}'));
  vi.stubGlobal('fetch', fetchMock);
  const raw = (index: number) => String(fetchMock.mock.calls[index]![1]?.body);
  const body = (index: number) => JSON.parse(raw(index));
  return { fetchMock, raw, body };
}

afterEach(() => vi.unstubAllGlobals());

describe.each(['send', 'prepareChecked'])('%s', (method) => {
  function submit(commands: Commands, form: ReturnType<typeof draft>, target = path) {
    if (method === 'send') return commands.send(target, session, form);
    const execute = commands.prepareChecked(target, session, form, (candidate) => candidate);
    return execute!();
  }

  it.each(['обрыв связи', '503', 'повреждённый JSON'])(
    'сохраняет тело после сбоя %s',
    async (failure) => {
      const commands = new Commands();
      const { fetchMock, raw, body } = mockRequests();
      if (failure === 'обрыв связи') fetchMock.mockRejectedValueOnce(new TypeError('Обрыв связи'));
      else if (failure === '503')
        fetchMock.mockResolvedValueOnce(new Response('{}', { status: 503 }));
      else fetchMock.mockResolvedValueOnce(new Response('{', { status: 201 }));

      const form = draft(3);
      await expect(submit(commands, form)).rejects.toThrow();
      form.cargo.lines[0]!.quantity = 9;
      form.cargo.lines.push({ quantity: 4 });
      form.cargo.labels.push('Б');

      await submit(commands, draft(7));
      expect(body(0)).toMatchObject(draft(3));
      expect(body(0).idempotency_key).toEqual(expect.any(String));
      expect(raw(1)).toBe(raw(0));

      await submit(commands, draft(8));
      expect(body(2)).toMatchObject(draft(8));
      expect(body(2).idempotency_key).not.toBe(body(0).idempotency_key);
    },
  );

  it('различает намерения и пути и завершает повтор при 409', async () => {
    const commands = new Commands();
    const { fetchMock, raw, body } = mockRequests();
    fetchMock.mockRejectedValueOnce(new TypeError('Обрыв связи'));
    await expect(submit(commands, draft(1))).rejects.toThrow();

    const changed = draft(2);
    changed.cargo.lines[0]!.quantity = 5;
    await submit(commands, changed);
    await submit(commands, draft(3), '/api/v1/shipments/save');
    expect(body(1)).toMatchObject(changed);
    expect(body(2)).toMatchObject(draft(3));
    expect(body(1).idempotency_key).not.toBe(body(0).idempotency_key);
    expect(body(2).idempotency_key).not.toBe(body(0).idempotency_key);

    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 409 }));
    await expect(submit(commands, draft(4))).rejects.toMatchObject({ status: 409 });
    expect(raw(3)).toBe(raw(0));
    await submit(commands, draft(5));
    expect(body(4)).toMatchObject(draft(5));
    expect(body(4).idempotency_key).not.toBe(body(0).idempotency_key);
  });
});

it('не отправляет и не запоминает отклонённую форму', async () => {
  const commands = new Commands();
  const { fetchMock, body } = mockRequests();
  const invalid = commands.prepareChecked(path, session, draft(1), () => undefined);
  expect(invalid).toBeUndefined();
  expect(fetchMock).not.toHaveBeenCalled();
  await commands.send(path, session, draft(2));
  expect(body(0)).toMatchObject(draft(2));
});

it('фиксирует результат проверки и защищает его от изменений при повторе', async () => {
  const commands = new Commands();
  const { fetchMock, raw, body } = mockRequests();
  const form = draft(1);
  const execute = commands.prepareChecked(path, session, form, (candidate) => ({
    ...candidate,
    cargo: form.cargo,
    confirmed: true,
  }));
  form.cargo.labels.push('Б');
  fetchMock.mockRejectedValueOnce(new TypeError('Обрыв связи'));
  await expect(execute!()).rejects.toThrow();
  expect(body(0)).toEqual({ ...draft(1), confirmed: true, idempotency_key: expect.any(String) });

  const retry = commands.prepareChecked(path, session, draft(2), (candidate) => {
    expect(candidate).toEqual(body(0));
    const copy = candidate as ReturnType<typeof draft>;
    copy.cargo.lines[0]!.quantity = 10;
    return copy;
  });
  await retry!();
  expect(raw(1)).toBe(raw(0));
});
