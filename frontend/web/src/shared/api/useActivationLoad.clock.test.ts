import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useActivationLoad } from './useActivationLoad';

const hooks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  index: 0,
  deps: undefined as unknown[] | undefined,
  cleanup: undefined as (() => void) | undefined,
}));

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const index = hooks.index++;
    return (hooks.refs[index] ??= { current: initial });
  },
  useEffect: (effect: () => (() => void) | undefined, deps: unknown[]) => {
    const previousDeps = hooks.deps;
    if (previousDeps && deps.every((value, index) => Object.is(value, previousDeps[index]))) return;
    hooks.cleanup?.();
    hooks.deps = deps;
    hooks.cleanup = effect();
  },
}));

function render(active: boolean, load: (signal: AbortSignal) => Promise<void>) {
  hooks.index = 0;
  useActivationLoad(active, load, () => {});
}

const completedAt = 100_000;

beforeEach(() => {
  hooks.refs = [];
  hooks.deps = undefined;
  hooks.cleanup = undefined;
  vi.useFakeTimers();
  vi.setSystemTime(completedAt);
});

afterEach(() => {
  hooks.cleanup?.();
  vi.useRealTimers();
});

it.each([
  { age: -1, expectedCalls: 2 },
  { age: 0, expectedCalls: 1 },
  { age: 29_999, expectedCalls: 1 },
  { age: 30_000, expectedCalls: 2 },
])(
  'makes $expectedCalls load calls after reactivation at age $age ms',
  async ({ age, expectedCalls }) => {
    const load = vi.fn(async () => {});
    vi.setSystemTime(completedAt - 10_000);
    render(true, load);
    vi.setSystemTime(completedAt);
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(1);

    render(false, load);
    vi.setSystemTime(completedAt + age);
    render(true, load);
    expect(load).toHaveBeenCalledTimes(expectedCalls);
  },
);

it('keeps the newer success timestamp when an aborted request resolves later', async () => {
  let resolveFirst!: () => void;
  const firstRequest = new Promise<void>((resolve) => {
    resolveFirst = resolve;
  });
  const load = vi.fn(async (_signal: AbortSignal) => {}).mockReturnValueOnce(firstRequest);

  render(true, load);
  render(false, load);
  expect(load.mock.calls[0][0].aborted).toBe(true);
  render(true, load);
  await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(2);

  vi.setSystemTime(completedAt + 10_000);
  resolveFirst();
  await Promise.resolve();

  render(false, load);
  vi.setSystemTime(completedAt + 29_999);
  render(true, load);
  expect(load).toHaveBeenCalledTimes(2);

  render(false, load);
  vi.setSystemTime(completedAt + 30_000);
  render(true, load);
  expect(load).toHaveBeenCalledTimes(3);
});
