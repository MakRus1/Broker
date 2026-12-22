import { expect, it, vi } from 'vitest';
import { NotificationStore, type NotificationItem } from './notificationStore';

function remote(id: string, message: string, read = false): NotificationItem {
  return {
    id,
    remote: true,
    message,
    level: 'info',
    createdAt: 100,
    read,
    toast: false,
    resolved: false,
  };
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((complete, fail) => {
    resolve = complete;
    reject = fail;
  });
  return { promise, resolve, reject };
}

it('ignores a late dismissal failure and restarts first-poll display rules', async () => {
  const store = new NotificationStore();
  const old = deferred();
  store.setRemoteRead(() => old.promise);
  store.publish({ id: 'local', message: 'Saved', level: 'success' });
  const local = store.snapshot()[0];
  store.mergeRemote([remote('history', 'Old history', true), remote('later', 'Old arrival')]);
  store.clearRead();
  store.clearRemote();
  const cleared = store.snapshot();
  expect(cleared).toEqual([local]);
  const listener = vi.fn();
  store.subscribe(listener);

  old.reject(new Error('offline'));
  await Promise.resolve();
  expect(store.snapshot()).toBe(cleared);
  expect(listener).not.toHaveBeenCalled();

  const first = remote('history', 'New history');
  store.mergeRemote([first]);
  expect(store.snapshot()).toEqual([local, first]);
  const later = remote('later', 'New arrival');
  store.mergeRemote([first, later]);
  expect(store.snapshot()).toEqual([local, first, { ...later, toast: true }]);
});

it.each([true, false])('isolates delayed read results for a reused id (%s)', async (ok) => {
  const store = new NotificationStore();
  const old = deferred();
  const current = deferred();
  const read = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  store.setRemoteRead(read);
  store.mergeRemote([remote('shared', 'Old message')]);
  store.markRead('shared');
  store.clearRemote();

  const item = remote('shared', 'New message');
  store.mergeRemote([item]);
  expect(store.snapshot()).toEqual([item]);
  store.markRead(item.id);
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith([item.id]);
  const optimistic = store.snapshot();
  expect(optimistic).toEqual([{ ...item, read: true }]);
  const listener = vi.fn();
  store.subscribe(listener);

  if (ok) old.resolve();
  else old.reject(new Error('offline'));
  await Promise.resolve();
  store.mergeRemote([item]);
  expect(store.snapshot()).toBe(optimistic);
  expect(listener).not.toHaveBeenCalled();

  current.reject(new Error('offline'));
  await Promise.resolve();
  expect(store.snapshot()).toEqual([item]);
  expect(listener).toHaveBeenCalledTimes(1);
});

it.each([true, false])('isolates delayed dismissals for a reused id (%s)', async (ok) => {
  const store = new NotificationStore();
  const old = deferred();
  const current = deferred();
  const read = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(current.promise);
  store.setRemoteRead(read);
  store.mergeRemote([remote('shared', 'Old message', true)]);
  store.clearRead();
  store.clearRemote();

  const item = remote('shared', 'New message', true);
  store.mergeRemote([item]);
  expect(store.snapshot()).toEqual([item]);
  store.clearRead();
  expect(read).toHaveBeenCalledTimes(2);
  expect(read).toHaveBeenLastCalledWith([item.id], true);
  const empty = store.snapshot();
  expect(empty).toEqual([]);
  const listener = vi.fn();
  store.subscribe(listener);

  if (ok) old.resolve();
  else old.reject(new Error('offline'));
  await Promise.resolve();
  store.mergeRemote([item]);
  expect(store.snapshot()).toBe(empty);
  expect(listener).not.toHaveBeenCalled();

  current.reject(new Error('offline'));
  await Promise.resolve();
  expect(store.snapshot()).toEqual([item]);
  expect(listener).toHaveBeenCalledTimes(1);
});
