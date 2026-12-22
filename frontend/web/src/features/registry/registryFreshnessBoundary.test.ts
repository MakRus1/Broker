import { describe, expect, it } from 'vitest';
import { RegistryFreshness, REGISTRY_MAX_AGE_MS } from './registryFreshness';

describe('границы актуальности реестра', () => {
  it('не читает элементы устаревшего набора и сравнивает свежий набор', () => {
    const cache = new RegistryFreshness();
    const values = Array.from({ length: 1000 }, (_, index) => index);
    cache.complete(values, 1, 100);
    let reads = 0;
    const observed = new Proxy(values, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) reads += 1;
        return Reflect.get(target, property, receiver);
      },
    });

    expect(cache.isFresh(observed, 1, 100 + REGISTRY_MAX_AGE_MS)).toBe(false);
    expect(cache.isFresh(observed, 1, 99)).toBe(false);
    expect(reads).toBe(0);
    expect(cache.isFresh(observed, 1, 100 + REGISTRY_MAX_AGE_MS - 1)).toBe(true);
    expect(reads).toBe(values.length);
  });

  it('сохраняет копию параметров и использует Object.is', () => {
    const cache = new RegistryFreshness();
    const values = [NaN, -0];
    cache.complete(values, 2, 100);
    values[0] = 5;
    expect(cache.isFresh([NaN, -0], 2, 101)).toBe(true);
    expect(cache.isFresh([NaN, 0], 2, 101)).toBe(false);
    expect(cache.isFresh([NaN, -0], 3, 101)).toBe(false);
    cache.clear();
    expect(cache.isFresh([NaN, -0], 2, 101)).toBe(false);
  });
});
