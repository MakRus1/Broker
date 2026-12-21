import { expect, it, vi } from 'vitest';
import { NotificationStore, type NotificationItem } from './notificationStore';

function remote(id: string, createdAt = 100): NotificationItem {
  return {
    id,
    remote: true,
    message: 'Route changed',
    level: 'info',
    createdAt,
    read: false,
    toast: false,
    resolved: false,
  };
}

function deferredRead() {
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((_, rejectPromise) => {
    reject = rejectPromise;
  });
  return { promise, reject };
}

it.each([1, 25, 75])('bounds rollback request ID reads for %i marks', async (count) => {
  const store = new NotificationStore();
  const request = deferredRead();
  let idReads = 0;
  const read = vi.fn((ids: string[]) => {
    ids.forEach((id, index) => {
      Object.defineProperty(ids, index, {
        get() {
          idReads += 1;
          return id;
        },
      });
    });
    return request.promise;
  });
  store.setRemoteRead(read);
  const items = Array.from({ length: count }, (_, index) => remote(`server:${index}`));
  const alreadyRead = { ...remote('server:history'), read: true };
  store.mergeRemote([...items, alreadyRead]);
  store.markRead(count === 1 ? items[0].id : undefined);
  expect(read.mock.calls[0][0]).toHaveLength(count);
  expect(store.snapshot().every((item) => item.read)).toBe(true);

  idReads = 0;
  request.reject(new Error('offline'));
  await Promise.resolve();

  expect(idReads).toBeLessThanOrEqual(count + store.snapshot().length);
  expect(store.snapshot().filter((item) => !item.read)).toEqual(items);
});

it('rolls back only surviving unconfirmed remote marks and allows a successful retry', async () => {
  const store = new NotificationStore();
  const request = deferredRead();
  const read = vi.fn<(ids: string[]) => Promise<void>>().mockReturnValueOnce(request.promise);
  read.mockResolvedValue(undefined);
  store.setRemoteRead(read);
  const surviving = remote('server:surviving');
  const evicted = remote('server:evicted', 1);
  const confirmed = remote('server:confirmed');
  const alreadyRead = { ...remote('server:history'), read: true };
  const replaced = remote('server:replaced');
  store.publish({ id: 'local', message: 'Saved', level: 'success' });
  store.mergeRemote([surviving, evicted, confirmed, alreadyRead, replaced]);
  store.markRead();
  store.publish({ id: replaced.id, message: 'Local update', level: 'info' });
  store.resolve(replaced.id);

  const arrivals = Array.from({ length: 95 }, (_, index) => remote(`server:new:${index}`, 200));
  store.mergeRemote([...arrivals, surviving, { ...confirmed, read: true }, alreadyRead]);
  const before = store.snapshot();
  expect(before.some((item) => item.id === evicted.id)).toBe(false);
  expect(before.find((item) => item.id === surviving.id)?.read).toBe(true);

  request.reject(new Error('offline'));
  await Promise.resolve();

  expect(store.snapshot()).toEqual(
    before.map((item) => (item.id === surviving.id ? { ...item, read: false } : item)),
  );
  store.markRead(surviving.id);
  expect(read).toHaveBeenLastCalledWith([surviving.id]);
  await Promise.resolve();
  store.mergeRemote([surviving]);
  expect(store.snapshot().find((item) => item.id === surviving.id)?.read).toBe(true);
});
