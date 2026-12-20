import { expect, it } from 'vitest';
import type { Session } from '../../../shared/api/session';
import type { BankAccount } from '../../../shared/api/bff';
import { selectedAccount } from './PaymentAccount';

it('показывает счёт только для текущей сессии, владельца и выбранного ID', () => {
  const session = { permissions: ['counterparties.read_bank_accounts'] } as Session;
  const selected = { session, owner: 'company', id: 'primary' };
  const item = { id: 'primary', counterparty_id: 'company', number: '123' } as BankAccount;
  const result = {
    ...selected,
    items: [{ ...item, id: 'another' }, { ...item, counterparty_id: 'other' }, item],
  };
  expect(selectedAccount(selected, result)).toBe(item);
  expect(selectedAccount({ ...selected, owner: 'other' }, result)).toBeUndefined();
  expect(selectedAccount({ ...selected, id: 'another' }, result)).toBeUndefined();
  expect(selectedAccount({ ...selected, session: { ...session } }, result)).toBeUndefined();
  expect(selectedAccount(selected, { ...result, items: [] })).toBeUndefined();
  const denied = { ...selected, session: { ...session, permissions: [] } };
  expect(selectedAccount(denied, { ...denied, items: [item] })).toBeUndefined();
});
