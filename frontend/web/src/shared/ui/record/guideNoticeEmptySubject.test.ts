import { expect, it, vi } from 'vitest';
import { preferenceKey } from '../../../features/registry/registryPreferences';
import { claimGuideNotice } from './guideNotice';

it.each(['', ' ', '\t\n', '\u00a0'])(
  'не обращается к хранилищу без пользователя: %j',
  (subject) => {
    const read = vi.fn();
    const set = vi.fn();

    expect(claimGuideNotice({ read, set }, subject, false)).toBe(false);
    expect(claimGuideNotice({ read, set }, subject, true)).toBe(false);
    expect(read).toHaveBeenCalledTimes(0);
    expect(set).toHaveBeenCalledTimes(0);
  },
);

it('сохраняет исходный идентификатор пользователя в ключе', () => {
  const read = vi.fn();
  const set = vi.fn();
  const subject = ' author ';

  expect(claimGuideNotice({ read, set }, subject, false)).toBe(true);
  expect(set).toHaveBeenCalledWith(preferenceKey(subject, 'guide-help', 'seen-modes'), ['view']);
});
