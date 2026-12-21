import { expect, it, vi } from 'vitest';
import { NotificationStore } from './notificationStore';

it('only updates and notifies when a visible toast is hidden', () => {
  const store = new NotificationStore();
  const action = { label: 'Retry', run: vi.fn() };
  const otherAction = { label: 'Open', run: vi.fn() };
  store.publish({ id: 'target', remote: true, level: 'warning', message: 'Problem', action });
  store.publish({ id: 'other', level: 'info', message: 'Other', action: otherAction });
  const remoteRead = vi.fn(async () => {});
  store.setRemoteRead(remoteRead);
  const listener = vi.fn();
  store.subscribe(listener);

  const before = store.snapshot();
  const saved = before.map((item) => ({
    ...item,
    action: item.action ? { ...item.action } : undefined,
  }));
  store.hideToast('missing');
  expect(store.snapshot()).toBe(before);
  expect(listener).not.toHaveBeenCalled();

  store.hideToast('target');
  const after = store.snapshot();
  expect(after).not.toBe(before);
  expect(after).toEqual(
    saved.map((item) => (item.id === 'target' ? { ...item, toast: false } : item)),
  );
  expect(after[0]).toBe(before[0]);
  expect(after[1].action).toBe(action);
  expect(after[0].action).toBe(otherAction);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(remoteRead).not.toHaveBeenCalled();

  store.hideToast('target');
  store.hideToast('missing');
  expect(store.snapshot()).toBe(after);
  expect(listener).toHaveBeenCalledTimes(1);
  expect(remoteRead).not.toHaveBeenCalled();
});
