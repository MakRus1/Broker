import { useRelatedCreate } from '../../shared/forms/RelatedCreation';
import { useLocalization } from '../localization/Localization';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type BankAccount } from '../../shared/api/bff';
import { type Session } from '../../shared/api/session';
import { LookupField } from '../../shared/ui/LookupField';

export function BankAccountSelect({
  owner,
  label,
  value,
  currency,
  session,
  onChange,
}: {
  owner: string;
  label: string;
  value: string | null;
  currency: string;
  session: Session;
  onChange: (value: string | null) => void;
}) {
  const { translate } = useLocalization();
  const sequence = useRef(0);
  const resetOrder = useRef(0);
  const [list, setList] = useState({
    owner,
    session,
    order: 0,
    lookupKey: 0,
    items: [] as BankAccount[],
  });
  const sameContext = list.owner === owner && list.session === session;
  // Remount the lookup before it can display cached rows from another directory.
  const lookupKey = sameContext ? list.lookupKey : list.lookupKey + 1;
  const fetchAccounts = useCallback(
    async (signal: AbortSignal) => {
      if (!owner) return [];
      const order = ++sequence.current;
      const result = await api(
        '/api/v1/counterparties/bank-accounts/list',
        session,
        { counterparty_id: owner },
        signal,
      );
      if (signal.aborted || order < resetOrder.current) return [];
      // Only a successful load supersedes earlier requests in the same directory.
      setList((current) =>
        current.owner === owner && current.session === session && order > current.order
          ? { ...current, order, items: result.items }
          : current,
      );
      return result.items;
    },
    [owner, session],
  );
  useEffect(() => {
    resetOrder.current = ++sequence.current;
    setList({ owner, session, order: resetOrder.current, lookupKey, items: [] });
    if (!value || !owner) return;
    const controller = new AbortController();
    void fetchAccounts(controller.signal).catch(() => {
      // The field retains its value; opening the directory offers a retry.
    });
    return () => controller.abort();
  }, [fetchAccounts, owner, session, !!value, lookupKey]);
  const title = (item: BankAccount) =>
    `${item.name} · ${item.number} · ${item.currency}${item.archived ? translate('finance.archivedAccountSuffix') : ''}`;
  const load = useCallback(
    async (query: string, signal: AbortSignal) => {
      const accounts = await fetchAccounts(signal);
      const search = query.toLocaleLowerCase();
      return {
        items: accounts.filter(
          (item) =>
            ((item.currency === currency && !item.archived) || item.id === value) &&
            `${item.name} ${item.number} ${item.bank_name}`.toLocaleLowerCase().includes(search),
        ),
      };
    },
    [fetchAccounts, currency, value],
  );
  const selected = sameContext ? list.items.find((item) => item.id === value) : undefined;
  const create = useRelatedCreate({
    kind: 'bankAccount',
    defaults: { owner, currency },
    scope: JSON.stringify([session.subject, session.organization_id, owner, currency]),
    enabled:
      !!owner &&
      session.permissions.includes('counterparties.write_bank_accounts') &&
      session.permissions.includes('counterparties.read_bank_accounts'),
    onCreated(item) {
      const order = ++sequence.current;
      setList((current) => ({
        ...current,
        order,
        items: [...current.items.filter((account) => account.id !== item.id), item],
      }));
      onChange(item.id);
    },
  });
  return (
    <LookupField
      key={lookupKey}
      label={label}
      value={value ?? ''}
      selectedLabel={
        selected ? title(selected) : value ? translate('finance.accountUnavailable') : ''
      }
      placeholder={translate('finance.lookupPlaceholder')}
      load={load}
      onCreate={create}
      createLabel={translate('related.createBankAccount')}
      itemLabel={title}
      disabled={!owner}
      onChange={(item) => onChange(item?.id ?? null)}
    />
  );
}
