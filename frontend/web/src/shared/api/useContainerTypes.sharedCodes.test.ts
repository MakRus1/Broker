import { expect, it, vi } from 'vitest';
import type { Session } from './session';
import { useContainerTypes } from './useContainerTypes';

type Groups = ReturnType<typeof useContainerTypes>['groups'];
const requests: { resolve: (value: { items: Groups }) => void }[] = [];

vi.mock('./bff', () => ({
  api: () =>
    new Promise<{ items: Groups }>((resolve) => {
      requests.push({ resolve });
    }),
}));

class Consumer {
  state: unknown[] = [];
  index = 0;
  deps?: unknown[];
  cleanup?: () => void;

  render(session: Session) {
    current = this;
    this.index = 0;
    return useContainerTypes(session);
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

it('читает код каждой группы один раз для всех подписчиков общего ответа', async () => {
  requests.length = 0;
  const session = {} as Session;
  const consumers = [new Consumer(), new Consumer(), new Consumer()];
  for (const consumer of consumers) consumer.render(session);
  expect(requests).toHaveLength(1);

  const reads = [0, 0, 0];
  const items = ['RF', 'GP', 'RF'].map((value, index) => ({
    get code() {
      reads[index] += 1;
      return value;
    },
    name: 'Группа',
    iso_codes: [],
  }));
  requests[0].resolve({ items });
  await Promise.resolve();

  expect(reads).toEqual([1, 1, 1]);
  for (const consumer of consumers) {
    const result = consumer.render(session);
    expect(result.groups).toBe(items);
    expect(result.types).toEqual(['RF', 'GP', 'RF']);
    expect(result.failure).toBe('');
    consumer.cleanup?.();
  }
  expect(reads).toEqual([1, 1, 1]);
  expect(requests).toHaveLength(1);
});
