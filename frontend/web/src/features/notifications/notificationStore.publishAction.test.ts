import { expect, it, vi } from 'vitest';
import { NotificationStore } from './notificationStore';

const input = {
  id: 'preferences',
  level: 'warning' as const,
  message: 'Не удалось сохранить настройки',
};

it('обновляет маршрут на прежней позиции и сохраняет состояние уведомления', () => {
  const store = new NotificationStore();
  const now = vi.spyOn(Date, 'now').mockReturnValue(100);
  try {
    const action = { label: 'Повторить', run: vi.fn() };
    store.publish({ ...input, route: '/old', action });
    store.markRead(input.id);
    now.mockReturnValue(200);
    store.publish({ id: 'other', level: 'info', message: 'Сохранено' });
    const before = store.snapshot();
    const listener = vi.fn();
    store.subscribe(listener);

    expect(store.publish({ ...input, route: '/new', action })).toBe(input.id);
    const after = store.snapshot();
    expect(after).not.toBe(before);
    expect(after).toHaveLength(2);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toEqual({ ...before[1], route: '/new' });
    expect(after[1]).toMatchObject({ createdAt: 100, read: true, toast: false });
    expect(before[1].route).toBe('/old');
    expect(listener).toHaveBeenCalledTimes(1);
  } finally {
    now.mockRestore();
  }
});

it('различает смену метки и обработчика и пропускает эквивалентный повтор', async () => {
  const store = new NotificationStore();
  const first = vi.fn();
  const second = vi.fn();
  store.publish({ ...input, action: { label: 'Повторить', run: first } });
  store.hideToast(input.id);
  const listener = vi.fn();
  store.subscribe(listener);

  store.publish({ ...input, action: { label: 'Сохранить', run: first } });
  expect(store.snapshot()[0].action?.label).toBe('Сохранить');
  expect(listener).toHaveBeenCalledTimes(1);

  store.publish({ ...input, action: { label: 'Сохранить', run: second } });
  const snapshot = store.snapshot();
  expect(snapshot).toHaveLength(1);
  expect(snapshot[0]).toMatchObject({ read: false, toast: false, resolved: false });
  await snapshot[0].action?.run();
  expect(second).toHaveBeenCalledTimes(1);
  expect(first).not.toHaveBeenCalled();
  expect(listener).toHaveBeenCalledTimes(2);

  store.publish({ ...input, action: { label: 'Сохранить', run: second } });
  expect(store.snapshot()).toBe(snapshot);
  expect(listener).toHaveBeenCalledTimes(2);
});

it('удаляет действие и маршрут и снова открывает разрешённое уведомление', () => {
  const store = new NotificationStore();
  const action = { label: 'Повторить', run: vi.fn() };
  store.publish({ ...input, route: '/old', action });
  const listener = vi.fn();
  store.subscribe(listener);

  store.publish({ ...input, route: '/old' });
  expect(store.snapshot()[0].action).toBeUndefined();
  expect(store.snapshot()[0].route).toBe('/old');
  expect(listener).toHaveBeenCalledTimes(1);

  store.publish(input);
  expect(store.snapshot()[0].route).toBeUndefined();
  expect(store.snapshot()[0].toast).toBe(true);
  expect(listener).toHaveBeenCalledTimes(2);

  store.resolve(input.id);
  store.publish({ ...input, route: '/new', action });
  expect(store.snapshot()).toHaveLength(1);
  expect(store.snapshot()[0]).toMatchObject({
    route: '/new',
    action,
    read: false,
    toast: true,
    resolved: false,
  });
});

it('сохраняет серверный маршрут до следующей синхронизации', () => {
  const store = new NotificationStore();
  const remote = {
    ...input,
    remote: true,
    route: '/server',
    createdAt: 100,
    read: false,
    toast: false,
    resolved: false,
  };
  store.mergeRemote([remote]);
  const before = store.snapshot();
  const listener = vi.fn();
  store.subscribe(listener);

  store.publish({ ...input, route: '/local' });
  expect(store.snapshot()).toBe(before);
  expect(listener).not.toHaveBeenCalled();

  store.mergeRemote([{ ...remote, route: '/updated' }]);
  expect(store.snapshot()[0].route).toBe('/updated');
  expect(listener).toHaveBeenCalledTimes(1);
});
