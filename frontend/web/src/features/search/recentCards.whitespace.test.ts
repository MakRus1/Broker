import { describe, expect, it } from 'vitest';
import { restoreRecentCards } from './recentCards';

describe('restoreRecentCards: заголовки', () => {
  const card = {
    id: 'one',
    title: 'Карточка',
    detail: '',
    route: '/cards/12345678-1234-1234-1234-123456789abc',
  };

  it('пропускает пустые и пробельные заголовки, сохраняя допустимые дословно', () => {
    const spaced = { ...card, title: '  Название\t' };
    const longest = { ...card, title: 'я'.repeat(300) };
    const entries = [
      { ...card, title: '' },
      { ...card, title: '  ' },
      { ...card, title: '\t\n' },
      { ...card, title: '\u00a0' },
      { ...card, title: 'я'.repeat(301) },
      spaced,
      longest,
      spaced,
    ];

    expect(restoreRecentCards(entries)).toEqual([spaced, longest, spaced]);
  });

  it('не учитывает пробельные заголовки в лимите и не читает хвост', () => {
    const entries = [
      { ...card, title: '  ' },
      { ...card, title: '\t\u00a0' },
      ...Array(12).fill(card),
    ];
    Object.defineProperty(entries, entries.length, {
      get() {
        throw new Error('Чтение после 12 допустимых карточек');
      },
    });

    expect(restoreRecentCards(entries)).toEqual(Array(12).fill(card));
  });
});
