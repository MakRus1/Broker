import { describe, expect, it, vi } from 'vitest';
import { PreferenceStore, type PreferenceTransport } from './preferenceStore';

const key = 'broker:registry:author:columns';
const otherKey = 'broker:registry:author:other';

function setup() {
  const transport: PreferenceTransport = {
    list: vi.fn(async () => []),
    save: vi.fn(async (savedKey, value, revision) => ({
      key: savedKey,
      value,
      revision: revision + 1,
    })),
  };
  return new PreferenceStore('actor', 'author', 'org', transport, []);
}

describe('изменение подписок во время оповещения', () => {
  it('откладывает новые и повторные подписки до следующего события', () => {
    const store = setup();
    const calls: string[] = [];
    const repeated = () => calls.push('повторный');
    const added = () => calls.push('новый');
    let unsubscribe = () => {};
    let changed = false;
    store.subscribe(() => {
      calls.push('первый');
      if (!changed) {
        changed = true;
        unsubscribe();
        store.subscribe(repeated);
        store.subscribe(added);
      }
    });
    unsubscribe = store.subscribe(repeated);
    store.subscribe(() => calls.push('последний'));

    store.set(key, 'одно');
    expect(calls).toEqual(['первый', 'последний']);
    expect(store.snapshot()).toBe(1);
    expect(store.snapshotFor(key)).toBe(1);
    expect(store.snapshotFor(otherKey)).toBe(0);

    unsubscribe();
    store.set(key, 'два');
    expect(calls).toEqual(['первый', 'последний', 'первый', 'последний', 'повторный', 'новый']);
    expect(store.snapshot()).toBe(2);
    expect(store.snapshotFor(key)).toBe(2);
    expect(store.snapshotFor(otherKey)).toBe(0);
    store.dispose();
  });

  it('пропускает снятого слушателя и вызывает остальных по одному разу', () => {
    const store = setup();
    const calls: string[] = [];
    let unsubscribe = () => {};
    store.subscribe(() => {
      calls.push('первый');
      unsubscribe();
    });
    unsubscribe = store.subscribe(() => calls.push('снятый'));
    store.subscribe(() => calls.push('последний'));

    store.set(key, 'значение');
    expect(calls).toEqual(['первый', 'последний']);
    store.dispose();
  });
});
