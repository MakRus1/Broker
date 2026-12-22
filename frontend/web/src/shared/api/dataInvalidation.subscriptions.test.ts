import { afterEach, expect, it, vi } from 'vitest';
import {
  invalidateRegistryData,
  registryActivitySnapshot,
  registryDataRevision,
  subscribeRegistryActivity,
} from './dataInvalidation';

const cleanups: (() => void)[] = [];

function subscribe(listener: () => void) {
  const unsubscribe = subscribeRegistryActivity(listener);
  cleanups.push(unsubscribe);
  return unsubscribe;
}

afterEach(() => {
  for (const unsubscribe of cleanups.splice(0)) unsubscribe();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('откладывает новые и повторные подписки до следующего уведомления', () => {
  const calls: string[] = [];
  const removed = () => calls.push('удалённый');
  const renewed = () => calls.push('повторный');
  const added = () => calls.push('новый');
  let changed = false;
  function first() {
    calls.push('первый');
    if (changed) return;
    changed = true;
    stopFirst();
    stopRemoved();
    stopRenewed();
    subscribe(first);
    subscribe(renewed);
    subscribe(added);
  }
  const stopFirst = subscribe(first);
  const stopRemoved = subscribe(removed);
  const stopRenewed = subscribe(renewed);
  const stopStable = subscribe(() => calls.push('постоянный'));
  const revision = registryDataRevision();
  const activity = registryActivitySnapshot();

  invalidateRegistryData();
  expect(calls).toEqual(['первый', 'постоянный']);
  expect(registryDataRevision()).toBe(revision + 1);
  expect(registryActivitySnapshot()).toBe(activity + 1);

  calls.length = 0;
  stopFirst();
  stopRenewed();
  invalidateRegistryData();
  expect(calls).toEqual(['постоянный', 'первый', 'повторный', 'новый']);
  expect(registryDataRevision()).toBe(revision + 2);
  expect(registryActivitySnapshot()).toBe(activity + 2);

  calls.length = 0;
  stopStable();
  invalidateRegistryData();
  expect(calls).toEqual(['первый', 'повторный', 'новый']);
});

it('подключает события один раз на цикл и разделяет активность и ревизию', () => {
  const browser = new EventTarget();
  const page = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
  vi.stubGlobal('window', browser);
  vi.stubGlobal('document', page);
  const addWindow = vi.spyOn(browser, 'addEventListener');
  const addDocument = vi.spyOn(page, 'addEventListener');
  const removeWindow = vi.spyOn(browser, 'removeEventListener');
  const removeDocument = vi.spyOn(page, 'removeEventListener');
  const revision = registryDataRevision();

  for (let cycle = 1; cycle <= 2; cycle++) {
    const activity = registryActivitySnapshot();
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = subscribe(first);
    const stopSecond = subscribe(second);
    expect(addWindow).toHaveBeenCalledTimes(cycle);
    expect(addDocument).toHaveBeenCalledTimes(cycle);
    expect(addWindow).toHaveBeenCalledWith('focus', expect.any(Function));
    expect(addDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));

    page.visibilityState = 'hidden';
    page.dispatchEvent(new Event('visibilitychange'));
    expect(first).toHaveBeenCalledTimes(0);
    expect(second).toHaveBeenCalledTimes(0);
    expect(registryActivitySnapshot()).toBe(activity);

    browser.dispatchEvent(new Event('focus'));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    expect(registryActivitySnapshot()).toBe(activity + 1);
    expect(registryDataRevision()).toBe(revision);

    stopFirst();
    expect(removeWindow).toHaveBeenCalledTimes(cycle - 1);
    expect(removeDocument).toHaveBeenCalledTimes(cycle - 1);
    page.visibilityState = 'visible';
    page.dispatchEvent(new Event('visibilitychange'));
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
    expect(registryActivitySnapshot()).toBe(activity + 2);
    expect(registryDataRevision()).toBe(revision);

    stopSecond();
    stopSecond();
    expect(removeWindow).toHaveBeenCalledTimes(cycle);
    expect(removeDocument).toHaveBeenCalledTimes(cycle);
    expect(removeWindow).toHaveBeenCalledWith('focus', expect.any(Function));
    expect(removeDocument).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    browser.dispatchEvent(new Event('focus'));
    page.dispatchEvent(new Event('visibilitychange'));
    expect(registryActivitySnapshot()).toBe(activity + 2);
    expect(registryDataRevision()).toBe(revision);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  }
});
