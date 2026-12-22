import { expect, it, vi } from 'vitest';
import { NotificationStore, type NotificationItem } from './notificationStore';

function remote(id: string, createdAt: number, read: boolean): NotificationItem {
  return {
    id,
    remote: true,
    message: id,
    level: 'info',
    createdAt,
    read,
    toast: false,
    resolved: false,
  };
}

it('keeps the snapshot and skips subscribers and remote calls when nothing is read', () => {
  const store = new NotificationStore();
  const read = vi.fn().mockResolvedValue(undefined);
  const listener = vi.fn();
  store.setRemoteRead(read);
  store.subscribe(listener);
  const empty = store.snapshot();
  store.clearRead();
  store.clearRead();
  expect(store.snapshot()).toBe(empty);
  expect(listener).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();

  store.mergeRemote([remote('unread', 1, false)]);
  store.publish({ id: 'local', message: 'Local', level: 'info' });
  listener.mockClear();
  const unread = store.snapshot();
  store.clearRead();
  store.clearRead();
  expect(store.snapshot()).toBe(unread);
  expect(listener).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
});

it('clears mixed history, keeps remote items hidden, and restores them on failure', async () => {
  const store = new NotificationStore();
  let reject!: (error: Error) => void;
  const request = new Promise<void>((_, rejectPromise) => {
    reject = rejectPromise;
  });
  const read = vi.fn().mockReturnValue(request);
  store.setRemoteRead(read);
  store.publish({ id: 'local-read', message: 'Local', level: 'info' });
  store.markRead('local-read');
  const history = [remote('new', 30, false), remote('old', 20, true), remote('last', 10, false)];
  store.mergeRemote(history);
  store.clearRead();
  expect(store.snapshot().map((item) => item.id)).toEqual(['new', 'last']);
  expect(read).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledWith(['old'], true);
  store.mergeRemote(history);
  expect(store.snapshot().map((item) => item.id)).toEqual(['new', 'last']);
  const unchanged = store.snapshot();
  const listener = vi.fn();
  store.subscribe(listener);
  store.clearRead();
  expect(store.snapshot()).toBe(unchanged);
  expect(listener).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledOnce();
  reject(new Error('offline'));
  await Promise.resolve();
  expect(store.snapshot().map((item) => item.id)).toEqual(['new', 'old', 'last']);
  store.mergeRemote(history);
  expect(store.snapshot().map((item) => item.id)).toEqual(['new', 'old', 'last']);
});
