import { describe, expect, it } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import { isEmail, validateContacts } from './counterparties';

describe('Пробельные символы в домене почты', () => {
  it.each(['\u0085', '\u00a0', '\u2003', '\u202f'])('отклоняет внутренний пробел %s', (space) => {
    const email = `name@exam${space}ple.test`;
    expect(isEmail(email)).toBe(false);
    expect(() =>
      validateContacts([
        { name: '', position: '', email: 'name@example.test', phone: '' },
        { name: '', position: '', email: ` ${email} `, phone: '' },
      ]),
    ).toThrow(translate('ru', 'counterparty.contactEmail', { index: 2 }));
  });

  it.each(['name@example.test', 'name@почта.рф'])('принимает адрес %s', (email) => {
    expect(isEmail(email)).toBe(true);
    expect(() =>
      validateContacts([{ name: '', position: '', email: ` \u00a0${email}\u2003 `, phone: '' }]),
    ).not.toThrow();
  });
});
