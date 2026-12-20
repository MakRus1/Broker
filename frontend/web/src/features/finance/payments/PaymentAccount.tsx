import { useState, useEffect } from 'react';
import { api, type BankAccount } from '../../../shared/api/bff';
import type { Session } from '../../../shared/api/session';
import { useLocalization } from '../../localization/Localization';

type Selection = { session: Session; owner: string; id: string };
type Result = Selection & { items: BankAccount[] };
export function selectedAccount({ session, owner, id }: Selection, result?: Result) {
  if (
    !session.permissions.includes('counterparties.read_bank_accounts') ||
    result?.session !== session ||
    result.owner !== owner ||
    result.id !== id
  )
    return;
  return result.items.find((item) => item.id === id && item.counterparty_id === owner);
}

export function PaymentAccount({ session, owner, id }: Selection) {
  const { translate } = useLocalization();
  const [result, setResult] = useState<Result>();
  const allowed = session.permissions.includes('counterparties.read_bank_accounts');
  useEffect(() => {
    setResult(undefined);
    if (!allowed || !owner || !id) return;
    const controller = new AbortController();
    const finish = (items: BankAccount[]) => {
      if (!controller.signal.aborted) setResult({ session, owner, id, items });
    };
    void api(
      '/api/v1/counterparties/bank-accounts/list',
      session,
      { counterparty_id: owner },
      controller.signal,
    )
      .then((r) => finish(r.items))
      .catch(() => finish([]));
    return () => controller.abort();
  }, [allowed, session, owner, id]);
  const account = selectedAccount({ session, owner, id }, result);
  if (account)
    return (
      <span>
        {account.name} · {account.number} · {account.currency}
        {account.archived ? translate('finance.archivedAccountSuffix') : ''}
      </span>
    );
  if (allowed && owner && !result) return translate('filter.loading');
  return translate('finance.accountUnavailable');
}
