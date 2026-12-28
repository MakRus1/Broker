import { describe, expect, it } from 'vitest';
import { restoreRecentCards } from './recentCards';

const card = {
  id: 'card',
  title: 'Card',
  detail: 'Description',
  route: '/cards/12345678-1234-1234-1234-123456789abc',
};

describe('restoreRecentCards route identifiers', () => {
  it('accepts hexadecimal groups in either case without UUID version restrictions', () => {
    const upper = { ...card, route: '/CARDS/ABCDEF12-ABCD-FFFF-0000-ABCDEF123456' };
    const mixed = { ...card, route: '/recent-cards/aBcDeF12-3456-0000-FfFf-123456789AbC' };

    expect(restoreRecentCards([card, upper, mixed])).toEqual([card, upper, mixed]);
  });

  it('rejects misplaced hyphens and does not count invalid paths toward the limit', () => {
    const invalid = [
      { ...card, route: `/cards/${'-'.repeat(36)}` },
      { ...card, route: '/cards/1234567-81234-1234-1234-123456789abc' },
      { ...card, route: '/cards/12345678-123-41234-1234-123456789abc' },
      { ...card, route: '/cards/12345678-1234-123-41234-123456789abc' },
      { ...card, route: '/cards/12345678-1234-1234-123-4123456789abc' },
      { ...card, route: '/cards/12345678-1234-1234-1234-123456789abg' },
    ];
    const second = { ...card, id: 'second' };
    const valid = [card, second, card, ...Array(9).fill(second)];

    expect(restoreRecentCards([...invalid, ...valid, { ...card, id: 'extra' }])).toEqual(valid);
  });

  it('preserves section, title, detail and string id rules', () => {
    const withoutDetail = { ...card, id: '', detail: null };
    const longTitle = { ...card, title: 'x'.repeat(300) };
    const invalid = [
      { ...card, route: '/cards2/12345678-1234-1234-1234-123456789abc' },
      { ...card, route: '/cards/12345678-1234-1234-1234-123456789abc/' },
      { ...card, title: 'x'.repeat(301) },
      { ...card, title: '' },
      { ...card, title: null },
      { ...card, id: 1 },
    ];

    expect(restoreRecentCards([withoutDetail, ...invalid, longTitle])).toEqual([
      { ...withoutDetail, detail: '' },
      longTitle,
    ]);
  });
});
