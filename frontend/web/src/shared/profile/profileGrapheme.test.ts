import { expect, it, vi } from 'vitest';
import { profileName } from './profile';

it('сохраняет комбинируемые знаки в инициалах', () => {
  expect(profileName('Иванов И\u0301ван А\u0308\u0301нна')).toBe('Иванов И\u0301. А\u0308\u0301.');
});

it('сохраняет первую графему вне базовой многоязычной плоскости', () => {
  expect(profileName('Фамилия 👩‍💻работник 𐐀имя')).toBe('Фамилия 👩‍💻. 𐐀.');
});

function checkBoundaries(format: typeof profileName) {
  expect(format('Тест \u0A95\u0ACD\u0AB7X')).toBe('Тест \u0A95\u0ACD\u0AB7.');
  expect(format('Тест A\u102CX')).toBe('Тест A.');
  expect(format('Тест \u00AD\u0301X')).toBe('Тест \u00AD.');
  expect(format('Тест 🇦🇧🇨X')).toBe('Тест 🇦🇧.');
}

it('сохраняет границы графем в разных письменностях', () => {
  checkBoundaries(profileName);
});

it('работает при импорте без Intl.Segmenter', async () => {
  vi.resetModules();
  vi.stubGlobal('Intl', { Segmenter: undefined });
  try {
    const { profileName: profileNameWithoutSegmenter } = await import('./profile');
    checkBoundaries(profileNameWithoutSegmenter);
    expect(profileNameWithoutSegmenter('  author  ')).toBe('author');
    expect(profileNameWithoutSegmenter('Иванов И\u0301ван А\u0308\u0301нна')).toBe(
      'Иванов И\u0301. А\u0308\u0301.',
    );
    expect(profileNameWithoutSegmenter('Фамилия 👩‍💻работник 𐐀имя')).toBe('Фамилия 👩‍💻. 𐐀.');
    expect(profileNameWithoutSegmenter('Тест \u0600\u0627Б')).toBe('Тест \u0600\u0627.');
    expect(profileNameWithoutSegmenter('Тест \u0600\u200BX')).toBe('Тест \u0600.');
    expect(profileNameWithoutSegmenter('Тест \u0600اX')).toBe('Тест \u0600ا.');
    expect(profileNameWithoutSegmenter('Тест ก\u0E33X')).toBe('Тест ก\u0E33.');
    expect(profileNameWithoutSegmenter('Тест ก\u0301X')).toBe('Тест ก\u0301.');
    expect(profileNameWithoutSegmenter('Фамилия क्षमता')).toBe('Фамилия क्ष.');
    expect(profileNameWithoutSegmenter('Тест ক্ষX')).toBe('Тест ক্ষ.');
    expect(profileNameWithoutSegmenter('Тест ക്കX')).toBe('Тест ക്ക.');
    expect(profileNameWithoutSegmenter('Тест 🏴\u{E0067}\u{E007F}X')).toBe(
      'Тест 🏴\u{E0067}\u{E007F}.',
    );
    expect(profileNameWithoutSegmenter('Тест \u200B\u0301X')).toBe('Тест \u200B.');
    expect(profileNameWithoutSegmenter('Тест \u200E\u0301X')).toBe('Тест \u200E.');
    expect(profileNameWithoutSegmenter('Тест A\u0301X')).toBe('Тест A\u0301.');
    expect(profileNameWithoutSegmenter('Фамилия A\u102BБ')).toBe('Фамилия A.');
    expect(profileNameWithoutSegmenter('Фамилия A\u200DB')).toBe('Фамилия A\u200D.');
    expect(profileNameWithoutSegmenter('Фамилия A\u200CB')).toBe('Фамилия A\u200C.');
    expect(profileNameWithoutSegmenter('Фамилия \u0000\u0301B')).toBe('Фамилия \u0000.');
    expect(profileNameWithoutSegmenter('Фамилия \u1100\u1161나')).toBe('Фамилия \u1100\u1161.');
  } finally {
    vi.unstubAllGlobals();
    vi.resetModules();
  }
});

it('сохраняет фамилию, логин и формат при разных пробелах и пустом вводе', () => {
  expect(profileName('  И\u0301ванов\tИван  Иванович  ')).toBe('И\u0301ванов И. И.');
  expect(profileName('  author  ')).toBe('author');
  expect(profileName('   ')).toBe('');
  expect(profileName('')).toBe('');
});
