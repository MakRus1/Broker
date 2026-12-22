import type { PointerEvent as ReactPointerEvent } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useRowSelection } from './useRowSelection';

const hooks = vi.hoisted(() => ({
  slots: [] as unknown[],
  index: 0,
  deps: undefined as readonly unknown[] | undefined,
  cleanup: undefined as void | (() => void),
}));

vi.mock('react', () => ({
  useState(initial: unknown) {
    const index = hooks.index++;
    if (index >= hooks.slots.length) hooks.slots.push(initial);
    return [
      hooks.slots[index],
      (value: unknown) => {
        hooks.slots[index] = typeof value === 'function' ? value(hooks.slots[index]) : value;
      },
    ];
  },
  useRef(initial: unknown) {
    const index = hooks.index++;
    hooks.slots[index] ??= { current: initial };
    return hooks.slots[index];
  },
  useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
    const previous = hooks.deps;
    if (previous && deps.every((value, i) => Object.is(value, previous[i]))) return;
    hooks.cleanup?.();
    hooks.deps = deps;
    hooks.cleanup = effect();
  },
}));

const ids = ['a', 'b', 'c', 'd'];
type Listener = (event: PointerEvent) => void;
const listeners = new Map<string, Set<Listener>>();
const frames = new Map<number, FrameRequestCallback>();
let nextFrame = 0;

function render() {
  hooks.index = 0;
  return useRowSelection(ids);
}

function start(pointerId: number, row: string, shiftKey = false, pointerType = 'mouse') {
  const event = {
    pointerId,
    pointerType,
    button: 0,
    shiftKey,
    clientX: ids.indexOf(row),
    clientY: 200,
    preventDefault() {},
  } as ReactPointerEvent;
  render().start(event, row);
  return render().selected;
}

function send(type: string, pointerId?: number, row = 'a') {
  const event = { pointerId, clientX: ids.indexOf(row), clientY: 200 } as PointerEvent;
  listeners.get(type)?.forEach((listener) => listener(event));
  return render().selected;
}

function tick() {
  expect(frames.size).toBe(1);
  const [id, callback] = [...frames.entries()][0];
  frames.delete(id);
  callback(0);
  return render().selected;
}

function expectIdle() {
  expect(frames.size).toBe(0);
  for (const group of listeners.values()) expect(group.size).toBe(0);
}

beforeEach(() => {
  hooks.slots = [];
  hooks.deps = undefined;
  hooks.cleanup = undefined;
  listeners.clear();
  frames.clear();
  vi.stubGlobal('window', {
    addEventListener(type: string, listener: Listener) {
      const group = listeners.get(type) ?? new Set<Listener>();
      group.add(listener);
      listeners.set(type, group);
    },
    removeEventListener(type: string, listener: Listener) {
      listeners.get(type)?.delete(listener);
    },
  });
  vi.stubGlobal('innerHeight', 600);
  vi.stubGlobal('document', {
    elementFromPoint: (x: number) => ({
      closest: () => ({ dataset: { selectionRow: ids[x] } }),
    }),
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});

afterEach(() => {
  hooks.cleanup?.();
  vi.unstubAllGlobals();
});

it.each(['pointerup', 'pointercancel'])('игнорирует чужое событие %s', (type) => {
  start(1, 'b');
  send('pointermove', 1, 'c');
  expect(tick()).toEqual(new Set(['b', 'c']));
  expect(send(type, 2)).toEqual(new Set(['b', 'c']));
  send('pointermove', 1, 'd');
  expect(tick()).toEqual(new Set(['b', 'c', 'd']));
  send(type, 1);
  expectIdle();
});

it('сохраняет начало и диапазон при нажатии и движении другого указателя', () => {
  start(1, 'b');
  send('pointermove', 1, 'c');
  expect(tick()).toEqual(new Set(['b', 'c']));
  expect(start(2, 'd', false, 'pen')).toEqual(new Set(['b', 'c']));
  send('pointermove', 2, 'a');
  expect(tick()).toEqual(new Set(['b', 'c']));
  send('pointercancel', 2);
  send('pointerup', 2);
  send('pointermove', 1, 'a');
  expect(tick()).toEqual(new Set(['a', 'b']));
  send('pointerup', 1);
  expectIdle();
  expect(start(2, 'd', true)).toEqual(new Set(ids));
  expect(tick()).toEqual(new Set(ids));
});

it('не начинает выделение касанием и завершает его при потере фокуса', () => {
  expect(start(1, 'a', false, 'touch')).toEqual(new Set());
  expectIdle();
  start(2, 'c');
  expect(tick()).toEqual(new Set(['c']));
  expect(send('blur')).toEqual(new Set(['c']));
  expectIdle();
});

it('очистка сбрасывает диапазон и начало выделения с Shift', () => {
  start(1, 'a');
  send('pointermove', 1, 'c');
  expect(tick()).toEqual(new Set(['a', 'b', 'c']));
  render().clear();
  expect(render().selected).toEqual(new Set());
  expectIdle();
  expect(start(2, 'd', true)).toEqual(new Set(['d']));
});

it('при размонтировании снимает обработчики и отменяет следующий кадр', () => {
  start(1, 'a');
  tick();
  for (const type of ['pointermove', 'pointerup', 'pointercancel', 'blur']) {
    expect(listeners.get(type)?.size).toBe(1);
  }
  expect(frames.size).toBe(1);
  hooks.cleanup?.();
  hooks.cleanup = undefined;
  expectIdle();
});
