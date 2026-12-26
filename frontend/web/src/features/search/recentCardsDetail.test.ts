import { describe, expect, it } from 'vitest';
import { restoreRecentCards } from './recentCards';

const card = {
  id: 'one',
  title: 'Card',
  route: '/cards/12345678-1234-1234-1234-123456789abc',
};

describe('restoreRecentCards detail', () => {
  it('restores a safe description without changing the input', () => {
    const inputs = [
      { ...card },
      { ...card, detail: null },
      { ...card, detail: { label: 'broken' } },
      { ...card, detail: ['broken'] },
      { ...card, detail: 42 },
      { ...card, detail: '  Description  ' },
    ];
    const original = structuredClone(inputs);

    expect(restoreRecentCards(inputs)).toEqual([
      ...inputs.slice(0, 5).map((entry) => ({ ...entry, detail: '' })),
      inputs[5],
    ]);
    expect(inputs).toEqual(original);
    expect(restoreRecentCards(inputs)[0]).not.toBe(inputs[0]);
  });

  it('filters invalid cards and keeps the first twelve valid cards in order', () => {
    const valid = Array.from({ length: 13 }, (_, index) => ({
      ...card,
      id: String(index),
      detail: index === 0 ? { broken: true } : 'valid',
    }));
    const invalid = [
      { ...card, route: 'https://example.com/cards/12345678-1234-1234-1234-123456789abc' },
      { ...card, title: 'x'.repeat(301) },
      { ...card, title: null },
    ];
    const result = restoreRecentCards([
      invalid[0],
      valid[0],
      ...invalid.slice(1),
      ...valid.slice(1),
    ]);

    expect(result).toEqual(
      valid.slice(0, 12).map((entry, index) => ({
        ...entry,
        detail: index === 0 ? '' : 'valid',
      })),
    );
  });
});
