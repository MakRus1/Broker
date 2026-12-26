import { expect, it, vi } from 'vitest';
import { NotificationStore, type NotificationItem } from './notificationStore';

function remote(id: string, read = false): NotificationItem {
  return {
    id,
    remote: true,
    message: id,
    level: 'info',
    createdAt: 100,
    read,
    toast: false,
    resolved: false,
  };
}

it('preserves the snapshot and stays silent when there are no remote items', () => {
  const store = new NotificationStore();
  const listener = vi.fn();
  store.subscribe(listener);
  const empty = store.snapshot();
  store.clearRemote();
  expect(store.snapshot()).toBe(empty);
  expect(listener).not.toHaveBeenCalled();

  store.publish({ id: 'local', message: 'Local', level: 'info' });
  const local = store.snapshot();
  listener.mockClear();
  store.clearRemote();
  expect(store.snapshot()).toBe(local);
  expect(listener).not.toHaveBeenCalled();

  store.mergeRemote([remote('remote')]);
  listener.mockClear();
  store.clearRemote();
  expect(store.snapshot()).toEqual(local);
  expect(store.snapshot()).not.toBe(local);
  expect(listener).toHaveBeenCalledTimes(1);
});

it('resets a remote session without visible remote items and ignores its late failure', async () => {
  const store = new NotificationStore();
  let reject!: (error: Error) => void;
  const request = new Promise<void>((_resolve, fail) => {
    reject = fail;
  });
  store.setRemoteRead(() => request);
  store.publish({ id: 'local', message: 'Local', level: 'info' });
  store.mergeRemote([remote('history'), remote('old-later', true)]);
  store.markRead('history');
  store.clearRead();
  const local = store.snapshot();
  const listener = vi.fn();
  store.subscribe(listener);

  store.clearRemote();
  expect(store.snapshot()).toBe(local);
  expect(listener).not.toHaveBeenCalled();
  reject(new Error('offline'));
  await Promise.resolve();
  expect(store.snapshot()).toBe(local);
  expect(listener).not.toHaveBeenCalled();

  const first = remote('history');
  store.mergeRemote([first]);
  expect(store.snapshot()).toContainEqual(first);
  const later = remote('later');
  const oldLater = remote('old-later');
  store.mergeRemote([first, later, oldLater]);
  expect(store.snapshot()).toContainEqual({ ...later, toast: true });
  expect(store.snapshot()).toContainEqual({ ...oldLater, toast: true });
});
