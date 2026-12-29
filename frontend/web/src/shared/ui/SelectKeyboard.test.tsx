import { expect, it, vi } from 'vitest';
import { selectKeyAction } from './Select';

vi.mock('../../features/localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));

it.each(['ArrowDown', 'ArrowUp'])('%s открывает список без сдвига от текущего выбора', (key) => {
  expect(selectKeyAction(key, false, 0, 50)).toBe('open');
  expect(selectKeyAction(key, true, 39, 50)).toBe(key === 'ArrowDown' ? 40 : 38);
  expect(selectKeyAction(key, true, -1, 0)).toBe(-1);
});
it('стрелки переходят через границы выдачи', () => {
  expect(selectKeyAction('ArrowDown', true, 4, 5)).toBe(0);
  expect(selectKeyAction('ArrowUp', true, 0, 5)).toBe(4);
});
it('только открытый список перехватывает Escape у диалога и Enter у кнопки', () => {
  expect(selectKeyAction('Escape', true, 0, 1)).toBe('close');
  expect(selectKeyAction('Escape', false, 0, 1)).toBeUndefined();
  expect(selectKeyAction('Enter', true, 0, 1)).toBe('choose');
  expect(selectKeyAction('Enter', false, 0, 1)).toBeUndefined();
  expect(selectKeyAction('Tab', true, 0, 1)).toBeUndefined();
});
