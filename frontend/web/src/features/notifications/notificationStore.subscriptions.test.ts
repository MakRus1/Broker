import { expect, it } from 'vitest';
import { NotificationStore } from './notificationStore';

it('откладывает повторную подписку и новые регистрации до следующего обновления', () => {
  const store = new NotificationStore();
  const calls: string[] = [];
  let unsubscribe = () => {};
  let oldUnsubscribe = () => {};
  const added = () => calls.push('новый');
  const listener = () => {
    calls.push('первый');
    if (calls.length === 1) {
      oldUnsubscribe = unsubscribe;
      unsubscribe();
      unsubscribe = store.subscribe(listener);
      store.subscribe(added);
    }
  };
  unsubscribe = store.subscribe(listener);
  store.subscribe(() => calls.push('второй'));

  store.publish({ id: 'one', level: 'info', message: 'Первое' });
  expect(calls).toEqual(['первый', 'второй']);

  oldUnsubscribe();
  store.publish({ id: 'two', level: 'info', message: 'Второе' });
  expect(calls).toEqual(['первый', 'второй', 'второй', 'первый', 'новый']);
});

it('пропускает снятого слушателя и не вызывает его повторную подписку в текущей рассылке', () => {
  const store = new NotificationStore();
  const calls: string[] = [];
  let unsubscribe = () => {};
  const listener = () => calls.push('снятый');
  store.subscribe(() => {
    calls.push('первый');
    unsubscribe();
    store.subscribe(listener);
  });
  unsubscribe = store.subscribe(listener);
  store.subscribe(() => calls.push('последний'));

  store.publish({ id: 'one', level: 'info', message: 'Первое' });
  expect(calls).toEqual(['первый', 'последний']);
  store.publish({ id: 'two', level: 'info', message: 'Второе' });
  expect(calls).toEqual(['первый', 'последний', 'первый', 'последний', 'снятый']);
});
