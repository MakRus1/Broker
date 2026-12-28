import { describe, expect, it } from 'vitest';
import { RegistryFreshness, REGISTRY_MAX_AGE_MS } from './registryFreshness';

describe('проверка ревизии актуальности реестра', () => {
  it('сбрасывает прежнюю загрузку при некорректной ревизии', () => {
    const cache = new RegistryFreshness();
    const invalidRevisions = [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, -Infinity, NaN];
    const inaccessible = new Proxy([] as unknown[], {
      get() {
        throw new Error('Параметры не должны читаться');
      },
    });

    for (const revision of invalidRevisions) {
      cache.complete(['query'], 0, 100);
      cache.complete(inaccessible, revision, 100);
      expect(cache.isFresh(['query'], 0, 100)).toBe(false);
      expect(cache.isFresh(['query'], revision, 100)).toBe(false);
    }
  });

  it('отклоняет некорректную ревизию без чтения параметров и сохраняет загрузку', () => {
    const cache = new RegistryFreshness();
    cache.complete(['query'], 0, 100);
    const inaccessible = new Proxy([] as unknown[], {
      get() {
        throw new Error('Параметры не должны читаться');
      },
    });

    for (const revision of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, Infinity, -Infinity, NaN]) {
      expect(cache.isFresh(inaccessible, revision, 100)).toBe(false);
      expect(cache.isFresh(['query'], 0, 100)).toBe(true);
    }
  });

  it('отклоняет совпадающую некорректную сохранённую ревизию до чтения параметров', () => {
    const cache = new RegistryFreshness();
    const inaccessible = new Proxy([] as unknown[], {
      get() {
        throw new Error('Параметры не должны читаться');
      },
    });
    Object.defineProperty(cache, 'loaded', {
      value: { identity: ['query'], revision: -1, at: 100 },
    });

    expect(cache.isFresh(inaccessible, -1, 100)).toBe(false);
  });

  it('принимает граничные ревизии и сохраняет сравнение параметров и срока', () => {
    const cache = new RegistryFreshness();
    for (const revision of [0, Number.MAX_SAFE_INTEGER]) {
      cache.complete([NaN, -0], revision, 100);
      expect(cache.isFresh([NaN, -0], revision, 100)).toBe(true);
      expect(cache.isFresh([NaN, -0], revision, 100 + REGISTRY_MAX_AGE_MS - 1)).toBe(true);
      expect(cache.isFresh([NaN, -0], revision, 100 + REGISTRY_MAX_AGE_MS)).toBe(false);
      expect(cache.isFresh([NaN, 0], revision, 100)).toBe(false);
      expect(cache.isFresh([NaN, -0], revision === 0 ? 1 : 0, 100)).toBe(false);
    }
  });
});
