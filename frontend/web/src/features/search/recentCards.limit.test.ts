import { describe, expect, it } from 'vitest';
import { restoreRecentCards } from './recentCards';

describe('restoreRecentCards', () => {
  it('stops reading after twelve valid cards, without counting invalid entries', () => {
    const card = {
      id: 'one',
      title: 'Card',
      detail: '',
      route: '/cards/12345678-1234-1234-1234-123456789abc',
    };
    const entries = [null, { ...card, title: 'x'.repeat(301) }, ...Array(12).fill(card), card];
    const reads: string[] = [];
    const observed = new Proxy(entries, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) reads.push(property);
        return Reflect.get(target, property, receiver);
      },
    });

    expect(restoreRecentCards(observed)).toEqual(Array(12).fill(card));
    expect(reads).toEqual(Array.from({ length: 14 }, (_, index) => String(index)));
  });

  it('preserves order and duplicates and handles short or malformed input', () => {
    const first = {
      id: 'first',
      title: 'First',
      detail: '',
      route: '/cards/12345678-1234-1234-1234-123456789abc',
    };
    const second = { ...first, id: 'second', title: 'Second' };
    expect(restoreRecentCards([first, { ...first, route: 'bad' }, second, first])).toEqual([
      first,
      second,
      first,
    ]);
    expect(restoreRecentCards(null)).toEqual([]);
    expect(restoreRecentCards([null, {}, false])).toEqual([]);
  });
});
