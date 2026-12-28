import { afterEach, expect, it, vi } from 'vitest';
import { interfaceLocale } from './interfaceText';

afterEach(() => vi.unstubAllGlobals());

it('распознаёт английский и его региональные варианты', () => {
  const document = { documentElement: { lang: 'en-US' } };
  vi.stubGlobal('document', document);

  for (const lang of ['en-US', 'en-GB', 'en', 'EN', 'eN-uS']) {
    document.documentElement.lang = lang;
    expect(interfaceLocale()).toBe('en');
  }
});

it('использует русский по умолчанию для остальных языков и без document', () => {
  const document = { documentElement: { lang: '' } };
  vi.stubGlobal('document', document);

  for (const lang of ['', 'ru', 'fr', 'english']) {
    document.documentElement.lang = lang;
    expect(interfaceLocale()).toBe('ru');
  }

  vi.stubGlobal('document', undefined);
  expect(interfaceLocale()).toBe('ru');
});
