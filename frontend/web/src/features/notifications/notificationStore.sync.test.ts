import { expect, it, vi } from 'vitest';
import { NotificationStore, type NotificationItem } from './notificationStore';

function remote(id: string): NotificationItem {
  return {
    id,
    remote: true,
    message: 'Route changed',
    level: 'info',
    createdAt: 100,
    read: false,
    toast: false,
    resolved: false,
  };
}

it('keeps the empty snapshot but initializes the first poll', () => {
  const store = new NotificationStore();
  const listener = vi.fn();
  store.subscribe(listener);
  const empty = store.snapshot();

  store.mergeRemote([]);
  store.mergeRemote([]);
  expect(store.snapshot()).toBe(empty);
  expect(listener).not.toHaveBeenCalled();

  store.mergeRemote([remote('server:new')]);
  expect(store.snapshot()[0].toast).toBe(true);
  expect(listener).toHaveBeenCalledTimes(1);
});

it('publishes ordered changes once and ignores equivalent items and actions', () => {
  const store = new NotificationStore();
  const listener = vi.fn();
  const secondListener = vi.fn();
  store.subscribe(listener);
  store.subscribe(secondListener);
  const run = vi.fn();
  const first = { ...remote('server:first'), action: { label: 'Open', run } };
  const second = remote('server:second');
  store.mergeRemote([first, second]);
  expect(store.snapshot().every((item) => !item.toast)).toBe(true);
  listener.mockClear();
  secondListener.mockClear();
  const initial = store.snapshot();

  store.mergeRemote([{ ...first, action: { ...first.action } }, { ...second }]);
  expect(store.snapshot()).toBe(initial);
  expect(listener).not.toHaveBeenCalled();
  expect(secondListener).not.toHaveBeenCalled();

  store.mergeRemote([second, first]);
  expect(store.snapshot().map((item) => item.id)).toEqual([second.id, first.id]);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(secondListener).toHaveBeenCalledTimes(1);

  const changes: Partial<NotificationItem>[] = [
    { message: 'Route updated' },
    { route: '/shipments/42/route' },
    { level: 'warning' },
    { action: { label: 'Retry', run } },
    { action: { label: 'Retry', run: vi.fn() } },
    { read: true },
    { resolved: true },
  ];
  let current: NotificationItem = first;
  for (const change of changes) {
    const previous = store.snapshot();
    listener.mockClear();
    secondListener.mockClear();
    current = { ...current, ...change };
    store.mergeRemote([second, current]);
    expect(store.snapshot()).not.toBe(previous);
    expect(store.snapshot()[1]).toMatchObject(change);
    expect(store.snapshot()[1].action?.run).toBe(current.action?.run);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(secondListener).toHaveBeenCalledTimes(1);
  }
});

it('preserves local history and keeps repeated bursts within display limits', () => {
  const store = new NotificationStore();
  store.publish({ id: 'local', message: 'Saved', level: 'success' });
  const local = store.snapshot()[0];
  store.mergeRemote([]);
  const batch = Array.from({ length: 101 }, (_, index) => remote(`server:${index}`));
  store.mergeRemote(batch);
  expect(store.snapshot()).toHaveLength(100);
  expect(store.snapshot()).toContain(local);
  expect(store.snapshot().filter((item) => item.toast)).toHaveLength(3);
  store.hideToast('server:0');
  const snapshot = store.snapshot();
  const listener = vi.fn();
  store.subscribe(listener);

  store.mergeRemote(batch.map((item) => ({ ...item })));
  expect(store.snapshot()).toBe(snapshot);
  expect(store.snapshot().filter((item) => item.toast)).toHaveLength(2);
  expect(listener).not.toHaveBeenCalled();
});

it('processes read confirmation even when the effective snapshot is unchanged', async () => {
  const store = new NotificationStore();
  store.setRemoteRead(async () => {});
  const item = remote('server:read');
  store.mergeRemote([item]);
  store.markRead(item.id);
  await Promise.resolve();
  const optimistic = store.snapshot();
  const listener = vi.fn();
  store.subscribe(listener);

  store.mergeRemote([{ ...item }]);
  store.mergeRemote([{ ...item, read: true }]);
  expect(store.snapshot()).toBe(optimistic);
  expect(listener).not.toHaveBeenCalled();

  store.mergeRemote([{ ...item }]);
  expect(store.snapshot()[0].read).toBe(false);
  expect(listener).toHaveBeenCalledTimes(1);
});

it('rolls back a rejected read after an unchanged poll', async () => {
  const store = new NotificationStore();
  store.setRemoteRead(async () => {
    throw new Error('offline');
  });
  const item = remote('server:read');
  store.mergeRemote([item]);
  store.markRead(item.id);
  const optimistic = store.snapshot();
  const listener = vi.fn();
  store.subscribe(listener);

  store.mergeRemote([{ ...item }]);
  expect(store.snapshot()).toBe(optimistic);
  expect(listener).not.toHaveBeenCalled();
  await Promise.resolve();
  expect(store.snapshot()[0].read).toBe(false);
  expect(listener).toHaveBeenCalledTimes(1);
});

it.each([true, false])(
  'keeps dismissed items hidden while awaiting the server (%s)',
  async (ok) => {
    const store = new NotificationStore();
    const dismiss = vi.fn(async () => {
      if (!ok) throw new Error('offline');
    });
    store.setRemoteRead(dismiss);
    const item = { ...remote('server:dismissed'), read: true };
    store.mergeRemote([item]);
    store.clearRead();
    const empty = store.snapshot();
    const listener = vi.fn();
    store.subscribe(listener);

    store.mergeRemote([{ ...item }]);
    expect(store.snapshot()).toBe(empty);
    expect(listener).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledWith([item.id], true);

    await Promise.resolve();
    if (ok) {
      store.mergeRemote([{ ...item }]);
      expect(store.snapshot()).toBe(empty);
      expect(listener).not.toHaveBeenCalled();
    } else {
      expect(store.snapshot()).toEqual([item]);
      expect(listener).toHaveBeenCalledTimes(1);
    }
  },
);
