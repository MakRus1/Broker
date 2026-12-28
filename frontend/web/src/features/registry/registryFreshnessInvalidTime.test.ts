import { describe, expect, it } from 'vitest';
import { RegistryFreshness, REGISTRY_MAX_AGE_MS } from './registryFreshness';

describe('проверка времени актуальности реестра', () => {
  it('сбрасывает отметку при некорректном времени загрузки', () => {
    const cache = new RegistryFreshness();
    for (const time of [-1, 0.5, Infinity, -Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      cache.complete(['query'], 1, 0);
      cache.complete(['query'], 1, time);
      expect(cache).toHaveProperty('loaded', undefined);
      expect(cache.isFresh(['query'], 1, 0)).toBe(false);
      expect(cache.isFresh(['query'], 1, 1)).toBe(false);
    }
  });

  it('отклоняет некорректное время проверки и сохраняет отметку', () => {
    const cache = new RegistryFreshness();
    cache.complete(['query'], 1, 0);
    for (const time of [-1, 0.5, Infinity, -Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      expect(cache.isFresh(['query'], 1, time)).toBe(false);
      expect(cache.isFresh(['query'], 1, 0)).toBe(true);
    }
  });

  it('сохраняет границу актуальности, ревизию и сравнение параметров', () => {
    const cache = new RegistryFreshness();
    cache.complete([NaN, -0], 1, 0);
    expect(cache.isFresh([NaN, -0], 1, 0)).toBe(true);
    expect(cache.isFresh([NaN, -0], 1, REGISTRY_MAX_AGE_MS - 1)).toBe(true);
    expect(cache.isFresh([NaN, -0], 1, REGISTRY_MAX_AGE_MS)).toBe(false);
    expect(cache.isFresh([NaN, -0], 2, 0)).toBe(false);
    expect(cache.isFresh([NaN, 0], 1, 0)).toBe(false);
    cache.complete(['query'], 1, Number.MAX_SAFE_INTEGER);
    expect(cache.isFresh(['query'], 1, Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(cache.isFresh(['query'], 1, Number.MAX_SAFE_INTEGER + 1)).toBe(false);
    expect(cache.isFresh(['query'], 1, Number.MAX_SAFE_INTEGER)).toBe(true);
  });
});
