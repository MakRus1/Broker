import { beforeEach, expect, it, vi } from 'vitest';
import type { Session } from './session';
import { useContainerTypes } from './useContainerTypes';

type Catalog = { items: ReturnType<typeof useContainerTypes>['groups'] };
type Request = {
  session: Session;
  signal: AbortSignal;
  resolve: (catalog: Catalog) => void;
  reject: (error: Error) => void;
};

const requests: Request[] = [];
vi.mock('./bff', () => ({
  api: (path: string, session: Session, body: unknown, signal: AbortSignal) => {
    expect(path).toBe('/api/v1/container-catalog');
    expect(body).toBeUndefined();
    return new Promise<Catalog>((resolve, reject) => {
      requests.push({ session, signal, resolve, reject });
    });
  },
}));

// Each consumer keeps its own state and effect lifecycle across renders.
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

const items = [
  { code: 'RF', name: 'Рефрижератор', iso_codes: ['45R1', '22R1'] },
  { code: 'GP', name: 'Универсальный', iso_codes: ['42G1', '22G1'] },
];
const empty = { groups: [], types: [], failure: '' };
const loaded = { groups: items, types: ['RF', 'GP'], failure: '' };

beforeEach(() => {
  requests.length = 0;
});

it('shares a pending catalog, preserves order and reloads after success', async () => {
  const session = {} as Session;
  const first = new Consumer();
  const second = new Consumer();
  expect(first.render(session, false)).toEqual(empty);
  expect(requests).toHaveLength(0);
  first.render(session);
  second.render(session);
  expect(requests).toHaveLength(1);
  expect(requests[0].session).toBe(session);
  requests[0].resolve({ items });
  await Promise.resolve();
  expect(first.render(session)).toEqual(loaded);
  expect(second.render(session)).toEqual(loaded);

  const third = new Consumer();
  expect(third.render(session)).toEqual(empty);
  expect(requests).toHaveLength(2);
  first.cleanup?.();
  second.cleanup?.();
  expect(requests[1].signal.aborted).toBe(false);
  third.cleanup?.();
  expect(requests[1].signal.aborted).toBe(true);
});

it('isolates session instances and ignores results from a previous session', async () => {
  const first = {} as Session;
  const second = {} as Session;
  const moving = new Consumer();
  const staying = new Consumer();
  moving.render(first);
  staying.render(first);
  moving.render(second);
  expect(requests).toHaveLength(2);
  expect(requests[0].session).toBe(first);
  expect(requests[1].session).toBe(second);
  expect(requests[0].signal.aborted).toBe(false);
  requests[1].resolve({ items });
  await Promise.resolve();
  requests[0].reject(new Error('Ошибка первой сессии'));
  await Promise.resolve();
  expect(moving.render(second)).toEqual(loaded);
  expect(staying.render(first)).toEqual({ ...empty, failure: 'Ошибка первой сессии' });
});

it('keeps loading for active consumers when another consumer is disabled', async () => {
  const session = {} as Session;
  const first = new Consumer();
  const second = new Consumer();
  first.render(session);
  second.render(session);
  first.render(session, false);
  expect(requests).toHaveLength(1);
  expect(requests[0].signal.aborted).toBe(false);
  requests[0].resolve({ items });
  await Promise.resolve();
  expect(first.render(session, false)).toEqual(empty);
  expect(second.render(session)).toEqual(loaded);
});

it('aborts on last departure and ignores a late response during a retry', async () => {
  const session = {} as Session;
  const first = new Consumer();
  const second = new Consumer();
  first.render(session);
  second.render(session);
  first.cleanup?.();
  expect(requests[0].signal.aborted).toBe(false);
  second.render(session, false);
  expect(requests[0].signal.aborted).toBe(true);
  second.render(session);
  expect(requests).toHaveLength(2);
  requests[0].resolve({ items });
  await Promise.resolve();
  expect(second.render(session)).toEqual(empty);
  const third = new Consumer();
  third.render(session);
  expect(requests).toHaveLength(2);
  expect(requests[1].signal.aborted).toBe(false);
  requests[1].resolve({ items });
  await Promise.resolve();
  expect(second.render(session)).toEqual(loaded);
  expect(third.render(session)).toEqual(loaded);
});

it('reports failures to all active consumers and retries on reactivation', async () => {
  const session = {} as Session;
  const first = new Consumer();
  const second = new Consumer();
  first.render(session);
  second.render(session);
  expect(requests).toHaveLength(1);
  requests[0].reject(new Error('Каталог недоступен'));
  await Promise.resolve();
  const failed = { ...empty, failure: 'Каталог недоступен' };
  expect(first.render(session)).toEqual(failed);
  expect(second.render(session)).toEqual(failed);
  first.render(session, false);
  expect(first.render(session, false)).toEqual(empty);
  first.render(session);
  expect(requests).toHaveLength(2);
  requests[1].resolve({ items });
  await Promise.resolve();
  expect(first.render(session)).toEqual(loaded);
  expect(second.render(session)).toEqual(failed);
});
