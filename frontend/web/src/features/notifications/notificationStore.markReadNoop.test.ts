import { expect, it, vi } from 'vitest';
import { NotificationStore } from './notificationStore';

it('keeps the snapshot and subscribers quiet for marks without visible changes', () => {
  const store = new NotificationStore();
  const read = vi.fn().mockResolvedValue(undefined);
  const listener = vi.fn();
  store.setRemoteRead(read);
  store.publish({ id: 'one', remote: true, message: 'One', level: 'info' });
  store.markRead('one');
  store.subscribe(listener);
  const snapshot = store.snapshot();

  store.markRead();
  expect(store.snapshot()).toBe(snapshot);
  expect(listener).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith(['one']);

  store.publish({ id: 'other', remote: true, message: 'Other', level: 'info' });
  listener.mockClear();
  const mixed = store.snapshot();
  expect(mixed.find((item) => item.id === 'other')?.read).toBe(false);

  store.markRead('missing');
  expect(store.snapshot()).toBe(mixed);
  expect(listener).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);

  store.markRead('one');
  expect(store.snapshot()).toBe(mixed);
  expect(listener).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);
});

it('marks only the selected item when another item is unread', () => {
  const store = new NotificationStore();
  const read = vi.fn().mockResolvedValue(undefined);
  store.setRemoteRead(read);
  store.publish({ id: 'remote', remote: true, message: 'Remote', level: 'info' });
  store.publish({ id: 'local', message: 'Local', level: 'info' });
  const before = store.snapshot();

  store.markRead('remote');

  expect(store.snapshot()).toEqual(
    before.map((item) => (item.id === 'remote' ? { ...item, read: true, toast: false } : item)),
  );
  expect(read).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledWith(['remote']);
});

it('hides a visible toast on an already read item without a remote write', () => {
  const store = new NotificationStore();
  const read = vi.fn().mockResolvedValue(undefined);
  const listener = vi.fn();
  store.setRemoteRead(read);
  store.publish({ id: 'toast', remote: true, message: 'Toast', level: 'info' });
  const item = store.snapshot()[0];
  item.read = true;
  expect(item.toast).toBe(true);
  store.subscribe(listener);

  store.markRead('toast');

  expect(store.snapshot()[0]).toMatchObject({ read: true, toast: false });
  expect(listener).toHaveBeenCalledOnce();
  expect(read).not.toHaveBeenCalled();
});

it('rolls back only a failed remote mark after a repeat', async () => {
  const store = new NotificationStore();
  let reject!: (error: Error) => void;
  const request = new Promise<void>((_, rejectPromise) => {
    reject = rejectPromise;
  });
  const read = vi.fn().mockReturnValue(request);
  const listener = vi.fn();
  store.setRemoteRead(read);
  store.publish({ id: 'remote', remote: true, message: 'Remote', level: 'info' });
  store.publish({ id: 'local', message: 'Local', level: 'info' });
  store.subscribe(listener);
  store.markRead();
  const marked = store.snapshot();
  expect(marked.find((item) => item.id === 'remote')).toMatchObject({ read: true, toast: false });
  expect(marked.find((item) => item.id === 'local')).toMatchObject({ read: true, toast: false });
  store.markRead('remote');
  expect(store.snapshot()).toBe(marked);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledWith(['remote']);

  reject(new Error('offline'));
  await Promise.resolve();
  expect(store.snapshot()).toEqual(
    marked.map((item) => (item.id === 'remote' ? { ...item, read: false } : item)),
  );
  expect(listener).toHaveBeenCalledTimes(2);
});
