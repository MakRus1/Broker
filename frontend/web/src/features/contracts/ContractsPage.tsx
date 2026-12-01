import {
  RecordFields,
  RecordHeading,
  RecordSection,
  RecordActions,
} from '../../shared/ui/record/RecordLayout';

import { RegistryPage } from '../../shared/ui/RegistryPage';
import { RecordPage } from '../../shared/ui/record/RecordPage';
import { useRegistryPage } from '../registry/useRegistryPage';
import { RelatedCreationHint, useRelatedRequests } from '../../shared/forms/RelatedCreation';
import { useDraftRecovery, draftStorageKey } from '../../shared/forms/useDraftRecovery';
import { DraftRecovery } from '../../shared/ui/record/DraftRecovery';
import { saveErrorMessage } from '../../shared/forms/saveError';

import { RegistryResultState } from '../../shared/ui/RegistryExperience';
import { RegistryHeading } from '../../shared/ui/RegistryHeading';
import { useLocalization } from '../localization/Localization';
import { BankAccountSelect } from '../counterparties/BankAccountSelect';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../../shared/api/http';
import { type Session } from '../../shared/api/session';
import { CustomerSelect, type Counterparty } from '../counterparties/CustomerSelect';
import { useColumnFilters } from '../registry/RegistryColumnFilters';
import { preferenceKey, useRegistryPreference } from '../registry/registryPreferences';
import { initialContractQuery, restoreContractQuery } from '../registry/registryQueryPreferences';
import { filterRequest } from '../registry/registryFilters';
import { type BankAccount } from '../counterparties/BankAccounts';
import { Select } from '../../shared/ui/Select';
import { currenciesWithCurrent } from '../finance/currencies';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import { DateInput } from '../../shared/dates/DateInput';
import { AutoLoadMore } from '../../shared/ui/AutoLoadMore';
import { useDiscardConfirmation } from '../../shared/ui/Dialog';
import { useFieldValidation } from '../../shared/forms/fieldValidation';
import { RegistryTable, useRegistryColumns, type RegistryColumn } from '../registry/RegistryTable';
import { CardNavigation } from '../../shared/ui/CardNavigation';
import { ChangeHistory } from '../../shared/ui/record/ChangeHistory';
import { SalesCustomerName } from '../sales/SalesCustomerName';
import type { MessageKey } from '../../../../shared/i18n/catalog';

const emptyParties: Counterparty[] = [];
type Cursor = { id: string; scope: string; text_value?: string; date_value?: string };

export interface Contract {
  id: string;
  own_company_id: string;
  counterparty_id: string;
  number: string;
  contract_date: string;
  valid_until: string | null;
  currency: string;
  own_bank_account_id: string | null;
  counterparty_bank_account_id: string | null;
  payment_delay_days: number | null;
  note: string | null;
  archived: boolean;
  revision: number;
}
type Draft = Omit<Contract, 'contract_date' | 'valid_until'> & {
  contract_date: CalendarDate | null;
  valid_until: CalendarDate | null;
};
const date = (value: string | null) =>
  value ? CalendarDate.fromISO(value).toDisplayString() : '—';
function newContract(): Draft {
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    own_company_id: '',
    counterparty_id: '',
    number: '',
    contract_date: CalendarDate.fromISO(
      `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    ),
    valid_until: null,
    currency: 'RUB',
    own_bank_account_id: null,
    counterparty_bank_account_id: null,
    payment_delay_days: null,
    note: null,
    archived: false,
    revision: 0,
  };
}
function PartyDetails({
  id,
  accountId,
  label,
  session,
}: {
  id: string;
  accountId: string | null;
  label: string;
  session: Session;
}) {
  const { translate } = useLocalization();
  const [name, setName] = useState(translate('finance.loading'));
  const [account, setAccount] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    request<{ counterparty: { name: string } }>(
      '/api/v1/counterparties/get',
      session,
      { id },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setName(result.counterparty.name);
      })
      .catch(() => {
        if (!controller.signal.aborted) setName(translate('forms.companyUnavailable'));
      });
    if (accountId && session.permissions.includes('counterparties.read_bank_accounts'))
      request<{ items: BankAccount[] }>(
        '/api/v1/counterparties/bank-accounts/list',
        session,
        { counterparty_id: id },
        controller.signal,
      )
        .then((result) => {
          if (!controller.signal.aborted) {
            const item = result.items.find((item) => item.id === accountId);
            setAccount(
              item
                ? `${item.name} · ${item.number} · ${item.bank_name}`
                : translate('forms.bankAccountUnavailable'),
            );
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setAccount(translate('forms.bankAccountUnavailable'));
        });
    return () => controller.abort();
  }, [id, accountId, session]);
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <a className="link" href={`#/counterparties/${id}`}>
          {name}
        </a>
      </dd>
      <dd className="record-party-account">
        {accountId
          ? account ||
            (session.permissions.includes('counterparties.read_bank_accounts')
              ? translate('forms.loadingBankAccount')
              : translate('forms.youDoNotHavePermissionToViewThisBankAccount'))
          : translate('forms.noBankAccountSelected')}
      </dd>
    </div>
  );
}

/** Подписи полей договора в истории. */
export const contractHistoryFields: Readonly<Record<string, MessageKey>> = {
  number: 'registryField.number',
  contract_date: 'registryField.contract_date',
  valid_until: 'registryField.valid_until',
  own_company_id: 'registryField.own_company_id',
  own_bank_account_id: 'forms.ownBankAccount',
  counterparty_id: 'registryField.counterparty_id',
  counterparty_bank_account_id: 'finance.counterpartyBankAccount',
  currency: 'registryField.currency',
  payment_delay_days: 'registryField.paymentDelay',
  note: 'shipment.note',
  archived: 'registryField.archived',
};

/** Счёт одной из сторон договора: ищется в счетах владельцев. */
function BankAccountName({
  id,
  owners,
  session,
}: {
  id: string;
  owners: string[];
  session: Session;
}) {
  const { translate } = useLocalization();
  const [label, setLabel] = useState('');
  useEffect(() => {
    if (!session.permissions.includes('counterparties.read_bank_accounts')) {
      setLabel(translate('forms.youDoNotHavePermissionToViewThisBankAccount'));
      return;
    }
    const controller = new AbortController();
    Promise.all(
      owners.map((owner) =>
        request<{ items: BankAccount[] }>(
          '/api/v1/counterparties/bank-accounts/list',
          session,
          { counterparty_id: owner },
          controller.signal,
        ).then(
          (result) => result.items,
          () => [] as BankAccount[],
        ),
      ),
    ).then((lists) => {
      if (controller.signal.aborted) return;
      const item = lists.flat().find((account) => account.id === id);
      setLabel(
        item
          ? `${item.name} · ${item.number} · ${item.bank_name}`
          : translate('forms.bankAccountUnavailable'),
      );
    });
    return () => controller.abort();
  }, [id, owners.join(), session, translate]);
  return <>{label || translate('forms.loadingBankAccount')}</>;
}

export function ContractsPage({
  route,
  session,
  onError,
  onTitle,
  onSaved,
  onCancel,
  active,
}: {
  active: boolean;
  route: string;
  session: Session;
  onError: (error: unknown) => void;
  onTitle: (title: string) => void;
  onSaved: (value: Contract) => void;
  onCancel: () => void;
}) {
  const { translate, locale, catalogVersion } = useLocalization();
  const titleCallback = useRef(onTitle);
  titleCallback.current = onTitle;
  const id = /^\/contracts\/([0-9a-f-]{36})/i.exec(route)?.[1];
  const creating = /^\/contracts\/new(?:\/|$)/.test(route);
  const related = useRelatedRequests()?.pending.get(route);
  const creationId = creating ? route.split('/')[3] : undefined;
  const [historyOpen, setHistoryOpen] = useState(false);
  const editing = creating || route.endsWith('/edit');
  const [value, setValue] = useState<Contract>();
  const [draft, setDraft] = useState<Draft>();
  const initialDraft = useRef('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [registryQuery, setRegistryQuery] = useRegistryPreference(
    preferenceKey(session.subject, 'contracts', 'query'),
    initialContractQuery,
    restoreContractQuery,
  );
  const columnFilters = useColumnFilters({
    registry: 'contracts',
    session,
    query: registryQuery,
    onChange: (filters) => setRegistryQuery((old) => ({ ...old, filters })),
    onSort: (sort, descending) => setRegistryQuery((old) => ({ ...old, sort, descending })),
  });
  const [version, setVersion] = useState(0);
  const loadPage = useCallback(
    (cursor: Cursor | undefined, signal: AbortSignal) => {
      setFailure('');
      return request<{ items: Contract[]; next_cursor?: Cursor }>(
        '/api/v1/contracts/list',
        session,
        { ...registryQuery, filters: filterRequest(registryQuery.filters), limit: 50, cursor },
        signal,
      );
    },
    [registryQuery, session],
  );
  const page = useRegistryPage({
    active: active && session.permissions.includes('contracts.read') && !id && !creating,
    refreshVersion: version,
    loadPage,
    onError: (error) => {
      setFailure((error as Error).message);
      onError(error);
    },
  });
  const items = page.items;
  const [partyNames, setPartyNames] = useState<Record<string, string>>({});
  const names = useRef<Record<string, string>>({});
  const [namesFailed, setNamesFailed] = useState(false);
  useEffect(() => {
    const missing = [
      ...new Set(items.flatMap((item) => [item.own_company_id, item.counterparty_id])),
    ].filter((id) => !(id in names.current));
    if (!missing.length) return;
    setNamesFailed(false);
    const controller = new AbortController();
    void (async () => {
      for (let start = 0; start < missing.length; start += 100) {
        const found = await request<{ items: Counterparty[] }>(
          '/api/v1/counterparties/list',
          session,
          { filters: [{ field: 'id', values: missing.slice(start, start + 100) }], limit: 100 },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        for (const id of missing.slice(start, start + 100))
          names.current[id] = translate('forms.companyUnavailableLabel');
        for (const party of found.items) names.current[party.id] = party.name;
        setPartyNames({ ...names.current });
      }
    })().catch(() => {
      if (!controller.signal.aborted) setNamesFailed(true);
    });
    return () => controller.abort();
  }, [items, session]);
  const [loading, setLoading] = useState(false);
  const validation = useFieldValidation();
  const { confirmDiscard, confirmation } = useDiscardConfirmation();
  const read = session.permissions.includes('contracts.read');
  const write = session.permissions.includes('contracts.write');
  useEffect(() => {
    if (creating) {
      setDraft((old) => {
        if (old) return old;
        const next = {
          ...newContract(),
          ...(related?.kind === 'contract' ? related.defaults : {}),
          ...(creationId ? { id: creationId } : {}),
        };
        initialDraft.current = JSON.stringify(next);
        return next;
      });
      setValue(undefined);
      return;
    }
    if (!id || !read) return;
    const controller = new AbortController();
    setLoading(true);
    setFailure('');
    request<{ contract: Contract }>('/api/v1/contracts/get', session, { id }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setValue(result.contract);
        setDraft({
          ...result.contract,
          contract_date: CalendarDate.fromISO(result.contract.contract_date),
          valid_until: result.contract.valid_until
            ? CalendarDate.fromISO(result.contract.valid_until)
            : null,
        });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFailure(error.message);
          onError(error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [id, creating, session, read, version]);
  useEffect(() => {
    // Сохранённый номер вкладки остаётся видимым, пока карточка загружается.
    if (!creating && id && (!value || value.id !== id)) return;
    titleCallback.current(
      creating
        ? translate('entity.newContract')
        : (value?.number ??
            (id ? translate('registryField.contract_id') : translate('nav.contracts'))),
    );
  }, [creating, id, value?.id, value?.number, locale, catalogVersion]);
  const columns: RegistryColumn<Contract>[] = [
    {
      id: 'number',
      labelKey: 'entity.contract',
      width: 240,
      required: true,
      sort: 'number',
      render: (item) => (
        <a
          href={`#/contracts/${item.id}`}
          className="link"
          onClick={(event) => event.stopPropagation()}
        >
          {item.number}
        </a>
      ),
    },
    {
      id: 'contract_date',
      sort: 'contract_date',
      labelKey: 'registryField.contract_date',
      width: 180,
      render: (item) => date(item.contract_date),
    },
    {
      id: 'valid_until',
      sort: 'valid_until',
      labelKey: 'registryField.valid_until',
      width: 180,
      render: (item) => date(item.valid_until),
    },
    {
      id: 'own_company',
      labelKey: 'registryField.own_company',
      width: 280,
      filterFields: ['own_company_id'],
      render: (item) =>
        partyNames[item.own_company_id] ??
        (namesFailed ? translate('forms.unavailable') : translate('finance.loading')),
    },
    {
      id: 'counterparty',
      labelKey: 'registryField.counterparty_id',
      width: 280,
      filterFields: ['counterparty_id'],
      render: (item) =>
        partyNames[item.counterparty_id] ??
        (namesFailed ? translate('forms.unavailable') : translate('finance.loading')),
    },
    {
      id: 'currency',
      labelKey: 'registryField.currency',
      width: 140,
      sort: 'currency',
      render: (item) => item.currency,
    },
    {
      id: 'archived',
      labelKey: 'registryField.archived',
      width: 180,
      sort: 'archived',
      render: (item) => (item.archived ? translate('filter.archived') : translate('filter.active')),
    },
    {
      id: 'payment_delay_days',
      labelKey: 'registryField.paymentDelay',
      width: 180,
      render: (item) => item.payment_delay_days ?? translate('routeFilter.pointNotSet'),
    },
  ];
  const columnState = useRegistryColumns(session.subject, 'contracts', columns, {
    active,
    query: registryQuery,
    apply: (raw) => setRegistryQuery(restoreContractQuery(raw)),
  });
  const dirty =
    editing &&
    !!draft &&
    JSON.stringify(draft) !== (creating ? initialDraft.current : JSON.stringify(value));
  const recovery = useDraftRecovery({
    storageKey: draftStorageKey(session, 'contract', id ?? creationId ?? 'new'),
    revision: value?.revision ?? 0,
    value: draft,
    dirty,
    enabled: editing && write && !!draft && !loading,
    onRestore(raw) {
      const saved = raw as Contract;
      if (
        !saved ||
        typeof saved.number !== 'string' ||
        typeof saved.own_company_id !== 'string' ||
        typeof saved.counterparty_id !== 'string' ||
        typeof saved.currency !== 'string'
      )
        throw new Error('Invalid draft');
      setDraft({
        ...saved,
        contract_date: saved.contract_date ? CalendarDate.fromISO(saved.contract_date) : null,
        valid_until: saved.valid_until ? CalendarDate.fromISO(saved.valid_until) : null,
      });
      if (!editing) location.hash = `/contracts/${id}/edit`;
    },
  });
  useEffect(() => {
    const leaving = (event: BeforeUnloadEvent) => {
      if (dirty || busy) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leaving);
    return () => window.removeEventListener('beforeunload', leaving);
  }, [dirty, busy]);

  if (!read)
    return (
      <section className="card">
        <h1>{translate('nav.contracts')}</h1>
        <p>{translate('forms.youDoNotHavePermissionToViewContracts')}</p>
      </section>
    );

  function cancel() {
    confirmDiscard(dirty, () => {
      setFailure('');
      recovery.discard();
      if (value && !creating)
        setDraft({
          ...value,
          contract_date: CalendarDate.fromISO(value.contract_date),
          valid_until: value.valid_until ? CalendarDate.fromISO(value.valid_until) : null,
        });
      onCancel();
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy || recovery.candidate) return;
    if (draft.own_company_id === draft.counterparty_id) {
      setFailure(translate('forms.selectDifferentPartiesToTheContract'));
      return;
    }
    setBusy(true);
    setFailure('');
    try {
      const { revision, ...body } = draft;
      const result = await request<{ contract: Contract }>('/api/v1/contracts/save', session, {
        ...body,
        number: creating && !draft.number.trim() ? null : draft.number,
        expected_revision: revision,
      });
      setValue(result.contract);
      setDraft({
        ...result.contract,
        contract_date: CalendarDate.fromISO(result.contract.contract_date),
        valid_until: result.contract.valid_until
          ? CalendarDate.fromISO(result.contract.valid_until)
          : null,
      });
      recovery.markSaved();
      onSaved(result.contract);
    } catch (error) {
      setFailure(saveErrorMessage(error, translate('forms.couldNotSaveTheContract')));
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  if (!id && !creating)
    return (
      <RegistryPage
        className="contracts-page"
        heading={
          <RegistryHeading
            columns={columnState}
            title={translate('nav.contracts')}
            count={page.count}
            loading={page.loading}
            onRefresh={() => setVersion((value) => value + 1)}
          >
            {write && (
              <a className="button primary" href="#/contracts/new">
                {translate('entity.newContract')}
              </a>
            )}
          </RegistryHeading>
        }
      >
        {failure && items.length > 0 && (
          <p className="error" role="alert">
            {failure}
          </p>
        )}
        <RegistryTable
          pageSource={page.source}
          items={items}
          emptyMessage={
            <RegistryResultState
              loading={page.loading}
              failed={Boolean(failure)}
              failureMessage={failure}
              filtered={Boolean(registryQuery.filters?.length)}
              title={translate('registryPage.noContracts')}
              onRetry={() => {
                setVersion((value) => value + 1);
              }}
              onReset={() => setRegistryQuery((old) => ({ ...old, filters: [] }))}
              create={
                write
                  ? {
                      label: translate('entity.newContract'),
                      onClick: () => {
                        location.hash = '/contracts/new';
                      },
                    }
                  : undefined
              }
            />
          }
          columns={columnState}
          filters={columnFilters}
          sort={registryQuery.sort}
          descending={registryQuery.descending}
          onSort={(sort) =>
            setRegistryQuery((old) => ({
              ...old,
              sort,
              descending: old.sort === sort ? !old.descending : false,
            }))
          }
          definitions={columns}
          onOpen={(item) => {
            location.hash = `/contracts/${item.id}`;
          }}
        />
        <AutoLoadMore
          enabled={page.more}
          loading={page.loading}
          failed={!!failure}
          onLoad={page.loadMore}
        />
      </RegistryPage>
    );
  return (
    <RecordPage className="financial-record-workbench">
      {write && (editing || recovery.saved) && <DraftRecovery recovery={recovery} />}
      {confirmation}
      <RecordHeading
        guide="contract"
        kind={translate('forms.contract')}
        title={
          creating
            ? translate('entity.newContract')
            : (value?.number ?? translate('registryField.contract_id'))
        }
        status={value ? translate(value.archived ? 'filter.archived' : 'filter.active') : undefined}
        metadata={
          value ? translate('forms.revisionValue', { revision: value.revision }) : undefined
        }
        mode={editing ? translate(creating ? 'record.creating' : 'record.editing') : undefined}
        actions={
          !editing && value && write ? (
            <a className="button primary" href={`#/contracts/${id}/edit`}>
              {translate('shipment.edit')}
            </a>
          ) : undefined
        }
      />
      {failure && !editing && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {loading && <p className="hint">{translate('forms.loadingContract')}</p>}
      {value && !editing && (
        <CardNavigation>
          <button type="button" aria-pressed={!historyOpen} onClick={() => setHistoryOpen(false)}>
            {translate('shipment.details')}
          </button>
          <button type="button" aria-pressed={historyOpen} onClick={() => setHistoryOpen(true)}>
            {translate('forms.changeHistory')}
          </button>
        </CardNavigation>
      )}
      {historyOpen && value && !editing ? (
        <ChangeHistory
          url="/api/v1/contracts/history"
          kind={translate('forms.contract')}
          id={value.id}
          version={value.revision}
          session={session}
          labels={contractHistoryFields}
          lookups={{
            counterparties: (party) => <SalesCustomerName id={party} session={session} />,
            bank_accounts: (account) => (
              <BankAccountName
                id={account}
                owners={[value.own_company_id, value.counterparty_id]}
                session={session}
              />
            ),
          }}
        />
      ) : editing && draft && write && !loading ? (
        <form
          className="counterparty-form document-editor"
          onSubmit={save}
          data-recovery-key={draftStorageKey(session, 'contract', id ?? creationId ?? 'new')}
          data-dirty={dirty}
          data-busy={busy}
          data-validation-attempted={validation.attempted}
          onInvalid={validation.onInvalid}
          onInput={validation.onInput}
        >
          <RelatedCreationHint route={route} />
          <>
            <fieldset disabled={busy || !!recovery.candidate}>
              <RecordSection title={translate('record.identification')}>
                <div className="record-fields record-fields-three">
                  <label>
                    {translate('registryField.contractNumber')}
                    <input
                      required={!creating}
                      name="number"
                      placeholder={creating ? translate('finance.automaticOnSave') : undefined}
                      maxLength={128}
                      value={draft.number}
                      onChange={(event) => setDraft({ ...draft, number: event.target.value })}
                    />
                  </label>
                  <label>
                    {translate('forms.contractDateRequired')}
                    <DateInput
                      required
                      name="contract_date"
                      min={CalendarDate.fromISO('1900-01-01')}
                      value={draft.contract_date}
                      onChange={(contract_date) => setDraft({ ...draft, contract_date })}
                    />
                  </label>
                  <label>
                    {translate('registryField.valid_until')}
                    <DateInput
                      value={draft.valid_until}
                      min={draft.contract_date ?? CalendarDate.fromISO('1900-01-01')}
                      onChange={(valid_until) => setDraft({ ...draft, valid_until })}
                    />
                  </label>
                </div>
              </RecordSection>
              <RecordSection title={translate('record.parties')}>
                <RecordFields>
                  <CustomerSelect
                    items={emptyParties}
                    label={translate('forms.ownLegalEntityRequired')}
                    required
                    ownCompany
                    session={session}
                    disabled={busy}
                    excludeId={draft.counterparty_id}
                    value={draft.own_company_id}
                    onChange={(own_company_id) =>
                      setDraft({ ...draft, own_company_id, own_bank_account_id: null })
                    }
                  />
                  <CustomerSelect
                    items={emptyParties}
                    label={translate('finance.counterpartyRequired')}
                    required
                    session={session}
                    disabled={
                      busy || (related?.kind === 'contract' && !!related.defaults.counterparty_id)
                    }
                    excludeId={draft.own_company_id}
                    value={draft.counterparty_id}
                    onChange={(counterparty_id) =>
                      setDraft({ ...draft, counterparty_id, counterparty_bank_account_id: null })
                    }
                  />
                </RecordFields>
              </RecordSection>
              <RecordSection title={translate('record.paymentTerms')}>
                <RecordFields>
                  <div>
                    <Select
                      label={translate('registryField.currency')}
                      value={draft.currency}
                      onChange={(currency) =>
                        setDraft({
                          ...draft,
                          currency,
                          own_bank_account_id: null,
                          counterparty_bank_account_id: null,
                        })
                      }
                      searchable
                      options={currenciesWithCurrent(draft.currency, locale)}
                    />
                  </div>
                  <div>
                    <BankAccountSelect
                      label={translate('forms.ownBankAccount')}
                      session={session}
                      owner={draft.own_company_id}
                      currency={draft.currency}
                      value={draft.own_bank_account_id}
                      onChange={(own_bank_account_id) =>
                        setDraft({ ...draft, own_bank_account_id })
                      }
                    />
                  </div>
                  <div>
                    <BankAccountSelect
                      label={translate('finance.counterpartyBankAccount')}
                      session={session}
                      owner={draft.counterparty_id}
                      currency={draft.currency}
                      value={draft.counterparty_bank_account_id}
                      onChange={(counterparty_bank_account_id) =>
                        setDraft({ ...draft, counterparty_bank_account_id })
                      }
                    />
                  </div>
                  <label>
                    {translate('registryField.paymentDelay')}
                    <input
                      type="number"
                      min={0}
                      max={36500}
                      step={1}
                      value={draft.payment_delay_days ?? ''}
                      onChange={(event) =>
                        setDraft({
                          ...draft,
                          payment_delay_days:
                            event.target.value === '' ? null : Number(event.target.value),
                        })
                      }
                    />
                  </label>
                </RecordFields>
              </RecordSection>
              <RecordSection title={translate('record.additional')}>
                <RecordFields>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={draft.archived}
                      disabled={!!related}
                      onChange={(event) => setDraft({ ...draft, archived: event.target.checked })}
                    />
                    {translate('filter.archived')}
                  </label>
                  <label className="record-wide">
                    {translate('shipment.note')}
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={draft.note ?? ''}
                      onChange={(event) => setDraft({ ...draft, note: event.target.value || null })}
                    />
                  </label>
                </RecordFields>
              </RecordSection>
            </fieldset>
          </>
          <RecordActions
            error={failure}
            issues={validation.issues}
            onIssueClick={validation.focusIssue}
            status={
              dirty
                ? translate(
                    recovery.persisted && !recovery.failed ? 'draft.local' : 'shipment.unsaved',
                  )
                : value
                  ? ''
                  : translate('record.creating')
            }
          >
            <button type="button" disabled={busy} onClick={cancel}>
              {translate('action.cancel')}
            </button>
            <button className="primary" disabled={busy || !!recovery.candidate}>
              {busy
                ? translate('shipment.saving')
                : translate(related ? 'related.createAndSelect' : 'action.save')}
            </button>
          </RecordActions>
        </form>
      ) : (
        value &&
        !editing && (
          <div className="record-layout-content">
            <RecordSection title={translate('record.identification')}>
              <dl className="record-layout-details">
                <div>
                  <dt>{translate('registryField.contract_date')}</dt>
                  <dd>{date(value.contract_date)}</dd>
                </div>
                <div>
                  <dt>{translate('registryField.valid_until')}</dt>
                  <dd>{date(value.valid_until)}</dd>
                </div>
              </dl>
            </RecordSection>
            <RecordSection title={translate('record.parties')}>
              <dl className="record-layout-details">
                <PartyDetails
                  label={translate('registryField.own_company_id')}
                  id={value.own_company_id}
                  accountId={value.own_bank_account_id}
                  session={session}
                />
                <PartyDetails
                  label={translate('registryField.counterparty_id')}
                  id={value.counterparty_id}
                  accountId={value.counterparty_bank_account_id}
                  session={session}
                />
              </dl>
            </RecordSection>
            <RecordSection title={translate('record.paymentTerms')}>
              <dl className="record-layout-details">
                <div>
                  <dt>{translate('registryField.currency')}</dt>
                  <dd>{value.currency}</dd>
                </div>
                <div>
                  <dt>{translate('registryField.paymentDelay')}</dt>
                  <dd>
                    {value.payment_delay_days === null
                      ? translate('forms.notSpecified')
                      : translate('forms.daysValue', { days: value.payment_delay_days })}
                  </dd>
                </div>
              </dl>
            </RecordSection>
            <RecordSection title={translate('record.additional')}>
              <dl className="record-layout-details">
                <div className="record-layout-wide">
                  <dt>{translate('shipment.note')}</dt>
                  <dd>{value.note || '—'}</dd>
                </div>
              </dl>
            </RecordSection>
          </div>
        )
      )}
    </RecordPage>
  );
}
