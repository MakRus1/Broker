import { expect, it } from 'vitest';
import { profileName } from './profile';

it('сохраняет комбинируемые знаки в инициалах', () => {
  expect(profileName('Иванов И\u0301ван А\u0308\u0301нна')).toBe('Иванов И\u0301. А\u0308\u0301.');
});

it('сохраняет первую графему вне базовой многоязычной плоскости', () => {
  expect(profileName('Фамилия 👩‍💻работник 𐐀имя')).toBe('Фамилия 👩‍💻. 𐐀.');
});

it('сохраняет границы графем в разных письменностях', () => {
  expect(profileName('Тест \u0A95\u0ACD\u0AB7X')).toBe('Тест \u0A95\u0ACD\u0AB7.');
  expect(profileName('Тест A\u102CX')).toBe('Тест A.');
  expect(profileName('Тест \u00AD\u0301X')).toBe('Тест \u00AD.');
  expect(profileName('Тест 🇦🇧🇨X')).toBe('Тест 🇦🇧.');
});

it('сохраняет фамилию, логин и формат при разных пробелах и пустом вводе', () => {
  expect(profileName('  И\u0301ванов\tИван  Иванович  ')).toBe('И\u0301ванов И. И.');
  expect(profileName('  author  ')).toBe('author');
  expect(profileName('   ')).toBe('');
  expect(profileName('')).toBe('');
});
