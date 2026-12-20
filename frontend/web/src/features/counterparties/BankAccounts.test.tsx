import { it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AccountFields, BankAccountCard, exitBankAccountEdit } from './BankAccounts';

const account = {
  id: 'a',
  counterparty_id: 'b',
  revision: 2,
  name: 'Основной',
  number: '1234',
  currency: 'RUB',
  bank_name: 'Банк',
  bic: null,
  swift: null,
  correspondent_account: null,
  iban: null,
  is_primary: true,
  archived: false,
};
it('сетка реквизитов', () => {
  const view = renderToStaticMarkup(<BankAccountCard account={account} />);
  const edit = renderToStaticMarkup(
    <AccountFields account={account} render={([key]) => <input name={key} />} />,
  );
  for (const html of [view, edit]) {
    expect(html.match(/record-grid-field/g)).toHaveLength(10);
  }
  expect(view).not.toContain('<button');
  expect(view).toContain('<dd>—</dd>');
  expect(edit).toContain('name="iban"');
});
it.each([true, false])('отмена при busy=%s', (busy) => {
  const discard = vi.fn(),
    clearDraft = vi.fn(),
    clearEditing = vi.fn(),
    after = vi.fn(),
    confirmDiscard = vi.fn((_dirty: boolean, _cb: () => void) => {});
  exitBankAccountEdit(
    { busy, dirty: true, confirmDiscard, discard },
    clearDraft,
    clearEditing,
    after,
  );
  for (const fn of [discard, clearDraft, clearEditing, after]) expect(fn).not.toHaveBeenCalled();
  if (busy) return expect(confirmDiscard).not.toHaveBeenCalled();
  expect(confirmDiscard).toHaveBeenCalledWith(true, expect.any(Function));
  confirmDiscard.mock.calls[0][1]();
  expect(clearDraft).toHaveBeenCalledWith(undefined);
  expect(clearEditing).toHaveBeenCalledWith(undefined);
  expect(discard).toHaveBeenCalledOnce();
  expect(after).toHaveBeenCalledOnce();
});
