import { beforeEach, expect, it, vi } from 'vitest';
import type { Session } from './session';
import { useContainerTypes } from './useContainerTypes';

type Groups = ReturnType<typeof useContainerTypes>['groups'];
type Request = {
  session: Session;
  signal: AbortSignal;
  resolve: (value: { items: Groups }) => void;
};

const requests: Request[] = [];
beforeEach(() => {
  requests.length = 0;
});
vi.mock('./bff', () => ({
  api: (_path: string, session: Session, _body: unknown, signal: AbortSignal) =>
    new Promise<{ items: Groups }>((resolve) => {
      requests.push({ session, signal, resolve });
    }),
}));

class Consumer {
  state: unknown[] = [];
  index = 0;
  deps?: unknown[];
  cleanup?: () => void;

  render(session: Session, enabled = true) {
    current = this;
    this.index = 0;
    return useContainerTypes(session, enabled);
  }
}

let current: Consumer;
vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const owner = current;
    const index = owner.index++;
    owner.state[index] ??= initial;
    return [owner.state[index], (value: unknown) => (owner.state[index] = value)];
  },
  useEffect: (effect: () => (() => void) | undefined, deps: unknown[]) => {
    const previous = current.deps;
    if (previous && deps.every((value, index) => Object.is(value, previous[index]))) return;
    current.cleanup?.();
    current.deps = deps;
    current.cleanup = effect();
  },
}));

it('сохраняет список кодов при повторной отрисовке и изолирует сессии', async () => {
  const firstSession = {} as Session;
  const secondSession = {} as Session;
  const first = new Consumer();
  const second = new Consumer();
  first.render(firstSession);
  second.render(firstSession);
  expect(requests).toHaveLength(1);
  const initial = first.render(firstSession);
  expect(first.render(firstSession).types).toBe(initial.types);

  const items = [
    { code: 'RF', name: 'Холод', iso_codes: [] },
    { code: 'GP', name: 'Общий', iso_codes: [] },
    { code: 'RF', name: 'Другой', iso_codes: [] },
  ];
  requests[0].resolve({ items });
  await Promise.resolve();
  const loaded = first.render(firstSession);
  expect(loaded.types).toEqual(['RF', 'GP', 'RF']);
  expect(first.render(firstSession).types).toBe(loaded.types);
  expect(second.render(firstSession).types).toEqual(loaded.types);

  expect(first.render(secondSession)).toEqual({ groups: [], types: [], failure: '' });
  expect(requests).toHaveLength(2);
  expect(requests[1].session).toBe(secondSession);
  const switched = first.render(secondSession);
  expect(switched.types).toEqual([]);
  expect(first.render(secondSession).types).toBe(switched.types);
  expect(second.render(firstSession).types).toEqual(['RF', 'GP', 'RF']);

  first.render(secondSession, false);
  expect(requests[1].signal.aborted).toBe(true);
  const disabled = first.render(secondSession, false);
  expect(first.render(secondSession, false).types).toBe(disabled.types);
  first.render(secondSession);
  expect(requests).toHaveLength(3);
  requests[1].resolve({ items });
  await Promise.resolve();
  expect(first.render(secondSession).types).toEqual([]);
  requests[2].resolve({ items });
  await Promise.resolve();
  const reloaded = first.render(secondSession);
  expect(reloaded.types).toEqual(['RF', 'GP', 'RF']);
  expect(first.render(secondSession).types).toBe(reloaded.types);
  expect(first.render(secondSession, false)).toEqual({ groups: [], types: [], failure: '' });
  first.cleanup?.();
  second.cleanup?.();
});

it('незавершённая отрисовка не меняет список кодов уже открытого экземпляра', async () => {
  const session = {} as Session;
  const consumer = new Consumer();
  consumer.render(session);
  const request = requests[requests.length - 1];
  request.resolve({ items: [{ code: 'GP', name: 'Общий', iso_codes: [] }] });
  await Promise.resolve();
  const shown = consumer.render(session);
  // Незавершённая ветка разделяет ссылки на состояние, но получает новый ответ.
  const draft = new Consumer();
  draft.state = consumer.state.slice();
  draft.render(session);
  const next = requests[requests.length - 1];
  next.resolve({ items: [{ code: 'RF', name: 'Холод', iso_codes: [] }] });
  await Promise.resolve();
  expect(draft.render(session).types).toEqual(['RF']);
  draft.cleanup?.();
  expect(consumer.render(session).types).toBe(shown.types);
  consumer.cleanup?.();
});
