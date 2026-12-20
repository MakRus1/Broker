import { RecordSection, RecordActions, RecordHeading } from '../../shared/ui/record/RecordLayout';
import { RecordField, RecordGrid } from '../../shared/ui/record/RecordGrid';
import { exitRecordEdit } from '../../shared/ui/record/recordExit';
import { RecordPage } from '../../shared/ui/record/RecordPage';
import type { ReactNode, ComponentPropsWithoutRef } from 'react';

import { draftStorageKey, useDraftRecovery } from '../../shared/forms/useDraftRecovery';
import { DraftRecovery } from '../../shared/ui/record/DraftRecovery';

import './bankAccounts.css';
import { useLocalization } from '../localization/Localization';
import { useEffect, useState, type FormEvent } from 'react';
import { Select } from '../../shared/ui/Select';
import { currenciesWithCurrent } from '../finance/currencies';
import { useFieldValidation } from '../../shared/forms/fieldValidation';
import { api, type BankAccount } from '../../shared/api/bff';
import { type Session } from '../../shared/api/session';
import { useDiscardConfirmation } from '../../shared/ui/Dialog';

export function exitBankAccountEdit(
  options: Omit<Parameters<typeof exitRecordEdit>[0], 'reset'>,
  setDraft: (v: undefined) => void,
  setEditing: (v: undefined) => void,
  after: () => void,
) {
  exitRecordEdit(
    {
      ...options,
      reset: () => {
        setDraft(undefined);
        setEditing(undefined);
      },
    },
    after,
  );
}
const accountFields = [
  ['name', 'counterparty.accountName', 256, 'account'],
  ['number', 'counterparty.accountNumber', 64, 'account'],
  ['currency', 'registryField.currency', 3, 'account'],
  ['bank_name', 'counterparty.bankName', 256, 'bank'],
  ['bic', 'counterparty.russianBankBIC', 9, 'bank'],
  ['swift', 'counterparty.foreignBankSWIFTBIC', 11, 'bank'],
  ['correspondent_account', 'counterparty.correspondentAccount', 64, 'bank'],
  ['iban', 'IBAN', 34, 'bank'],
] as const;

function newBankAccount(
  owner: string,
  currency = 'RUB',
  id: string = crypto.randomUUID(),
): BankAccount {
  return {
    id,
    counterparty_id: owner,
    name: '',
    number: '',
    currency,
    bank_name: '',
    bic: null,
    swift: null,
    correspondent_account: null,
    iban: null,
    is_primary: false,
    archived: false,
    revision: 0,
  };
}

export function BankAccounts({
  counterpartyId,
  session,
  archivedOwner,
  version,
  onError,
  onDirty,
  creation,
}: {
  counterpartyId: string;
  session: Session;
  archivedOwner: boolean;
  version: number;
  onError: (error: unknown) => void;
  onDirty: (dirty: boolean) => void;
  creation?: {
    id: string;
    currency: string;
    onSaved: (value: BankAccount) => void;
    onCancel: () => void;
  };
}) {
  const { translate } = useLocalization();
  const validation = useFieldValidation();
  const [items, setItems] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState<BankAccount | undefined>(() =>
    creation ? newBankAccount(counterpartyId, creation.currency, creation.id) : undefined,
  );
  const [draft, setDraft] = useState<BankAccount | undefined>(() =>
    creation ? newBankAccount(counterpartyId, creation.currency, creation.id) : undefined,
  );
  const [busy, setBusy] = useState(false);
  const dirty = !!draft && JSON.stringify(draft) !== JSON.stringify(editing);
  const write =
    session.permissions.includes('counterparties.write_bank_accounts') && !archivedOwner;
  const storageKey = draftStorageKey(session, 'bank-account', creation?.id ?? counterpartyId);
  const recovery = useDraftRecovery({
    storageKey,
    revision: draft?.revision ?? 0,
    value: { draft, baseline: editing },
    dirty,
    enabled: write && !!draft && !loading,
    revisionForDraft(raw) {
      const next = raw as { draft?: BankAccount };
      if (!next?.draft) return -1;
      return next.draft.revision === 0
        ? 0
        : (items.find((x) => x.id === next.draft?.id)?.revision ?? -1);
    },
    onRestore(raw) {
      const next = raw as { draft: BankAccount; baseline: BankAccount };
      if (
        !next?.draft ||
        next.draft.counterparty_id !== counterpartyId ||
        typeof next.draft.number !== 'string' ||
        !next.baseline
      )
        throw new Error('Invalid draft');
      setDraft(next.draft);
      setEditing(next.baseline);
    },
  });
  const { confirmDiscard, confirmation } = useDiscardConfirmation();
  useEffect(() => {
    onDirty(dirty || busy);
    return () => onDirty(false);
  }, [dirty, busy, onDirty]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailure('');
    api(
      '/api/v1/counterparties/bank-accounts/list',
      session,
      { counterparty_id: counterpartyId },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setItems(result.items);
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
  }, [counterpartyId, session, version, refresh, onError]);
  function edit(value?: BankAccount) {
    const next = value ?? newBankAccount(counterpartyId);
    validation.reset();
    setEditing(next);
    setDraft({ ...next });
    setFailure('');
  }
  function cancel() {
    exitBankAccountEdit(
      { busy, dirty, confirmDiscard, discard: recovery.discard },
      setDraft,
      setEditing,
      () => {
        validation.reset();
        setFailure('');
        creation?.onCancel();
      },
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy || recovery.candidate) return;
    setBusy(true);
    setFailure('');
    try {
      const { revision, ...body } = draft;
      const account = Object.fromEntries(
        accountFields.map(([field]) => [
          field,
          ['name', 'number', 'currency', 'bank_name'].includes(field)
            ? (draft[field] ?? '').trim()
            : (draft[field] ?? '').trim() || null,
        ]),
      );
      const result = await api('/api/v1/counterparties/bank-accounts/save', session, {
        ...body,
        ...account,
        expected_revision: revision,
      });
      recovery.markSaved();
      if (creation) {
        creation.onSaved(result.account);
        return;
      }
      setDraft(undefined);
      setEditing(undefined);
      setRefresh((value) => value + 1);
    } catch (error) {
      setFailure(
        error instanceof Error
          ? error.message
          : translate('counterparty.couldNotSaveTheBankAccount'),
      );
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  const editor = draft
    ? {
        draft,
        setDraft,
        creation: !!creation,
        disabled: busy || !!recovery.candidate,
        form: {
          'data-recovery-key': storageKey,
          'data-dirty': dirty,
          'data-busy': busy,
          'data-validation-attempted': validation.attempted,
          onSubmit: save,
          onInvalid: validation.onInvalid,
          onInput: validation.onInput,
        },
        actions: (
          <RecordActions
            error={failure}
            issues={validation.issues}
            onIssueClick={validation.focusIssue}
            status={
              dirty
                ? translate(
                    recovery.persisted && !recovery.failed ? 'draft.local' : 'shipment.unsaved',
                  )
                : draft.revision
                  ? ''
                  : translate('record.creating')
            }
          >
            <button type="button" onClick={cancel} disabled={busy}>
              {translate('action.cancel')}
            </button>
            <button className="primary" disabled={busy || !!recovery.candidate}>
              {busy
                ? translate('shipment.saving')
                : translate(creation ? 'related.createAndSelect' : 'action.save')}
            </button>
          </RecordActions>
        ),
      }
    : undefined;
  return (
    <section className="bank-accounts">
      {write && !loading && <DraftRecovery recovery={recovery} />}
      {!creation && (
        <div className="section-heading">
          <h2>
            {draft && !draft.revision
              ? translate('counterparty.newBankAccount')
              : translate('counterparty.bankAccounts')}
          </h2>
          {!draft && (
            <div className="bank-accounts-actions">
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(event) => setShowArchived(event.target.checked)}
                />
                {translate('finance.showArchived')}
              </label>
              {write && (
                <button className="primary" onClick={() => edit()}>
                  {translate('counterparty.addBankAccount')}
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {failure && !draft && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {creation && !write ? (
        <p role="alert" className="error">
          {translate('counterparty.restoreBeforeEditing')}
        </p>
      ) : draft ? (
        <BankAccountCard account={editing ?? draft} editor={editor} />
      ) : (
        <>
          {loading ? (
            <p className="hint">{translate('finance.loadingAccounts')}</p>
          ) : (
            <div className="bank-account-list">
              {items
                .filter((item) => showArchived || !item.archived)
                .map((item) => (
                  <BankAccountCard
                    key={item.id}
                    account={item}
                    onEdit={write ? () => edit(item) : undefined}
                  />
                ))}
              {!items.some((item) => showArchived || !item.archived) && (
                <p className="hint">
                  {items.length
                    ? translate('counterparty.noActiveBankAccounts')
                    : translate('counterparty.noBankAccountsYet')}
                </p>
              )}
            </div>
          )}
        </>
      )}
      {confirmation}
    </section>
  );
}

type Editor = {
  draft: BankAccount;
  setDraft: (next: BankAccount) => void;
  creation: boolean;
  disabled: boolean;
  form: ComponentPropsWithoutRef<'form'>;
  actions: ReactNode;
};
export function BankAccountCard({
  account,
  onEdit,
  editor,
}: {
  account: BankAccount;
  onEdit?: () => void;
  editor?: Editor;
}) {
  const { translate } = useLocalization();
  const form = (
    <form {...editor?.form} className="record-editor-form document-editor">
      <fieldset
        disabled={editor?.disabled}
        className="draft-recovery-fields"
        aria-label={translate('counterparty.bankAccountDetails')}
      >
        <AccountFields account={account} editor={editor} />
      </fieldset>
      {editor?.actions}
    </form>
  );
  if (editor?.creation) return <div className="financial-record-workbench">{form}</div>;
  const body = (
    <RecordPage className="financial-record-workbench record-stable-actions bank-account-body">
      <RecordHeading
        kind={translate('counterparty.bankAccountDetails')}
        title={account.name || translate('counterparty.newBankAccount')}
        status={
          account.revision
            ? translate(account.archived ? 'filter.archived' : 'filter.active')
            : undefined
        }
        metadata={
          account.revision
            ? translate('forms.revisionValue', { revision: account.revision })
            : undefined
        }
        mode={
          editor ? translate(account.revision ? 'record.editing' : 'record.creating') : undefined
        }
        actions={
          !editor && onEdit ? (
            <button type="button" className="primary" onClick={onEdit}>
              {translate('shipment.edit')}
            </button>
          ) : undefined
        }
      />
      {form}
    </RecordPage>
  );
  if (!account.revision) return body;
  return (
    <details className="bank-account-card" open={editor ? true : undefined}>
      <summary
        onClick={editor ? (e) => e.preventDefault() : undefined}
        className="bank-account-summary"
      >
        <span className="bank-account-identity">
          <strong>{account.name}</strong>
          <span className="bank-account-number">{account.number}</span>
        </span>
        <span className="bank-account-bank">{account.bank_name}</span>
        <span className="bank-account-status">
          <span>{account.currency}</span>
          {account.is_primary && (
            <span className="badge">{translate('counterparty.primaryAccount')}</span>
          )}
          {account.archived && <span className="badge">{translate('filter.archived')}</span>}
        </span>
      </summary>
      {body}
    </details>
  );
}
function AccountFields({ account, editor }: { account: BankAccount; editor?: Editor }) {
  const { translate, locale } = useLocalization();
  const draft = editor?.draft ?? account;
  return (
    <>
      {(
        [
          ['account', 'counterparty.bankAccountDetails'],
          ['bank', 'print.bankDetails'],
        ] as const
      ).map(([group, title]) => (
        <RecordSection key={group} title={translate(title)}>
          <RecordGrid editing={!!editor}>
            {accountFields
              .filter((f) => f[3] === group)
              .map(([field, label, maxLength]) => (
                <RecordField
                  key={field}
                  label={label === 'IBAN' ? label : translate(label)}
                  value={account[field]}
                >
                  {editor &&
                    (field === 'currency' ? (
                      <Select
                        label={translate('registryField.currency')}
                        value={draft.currency}
                        searchable
                        options={currenciesWithCurrent(draft.currency, locale)}
                        disabled={editor.disabled || editor.creation}
                        onChange={(currency) => editor.setDraft({ ...draft, currency })}
                      />
                    ) : (
                      <label>
                        {label === 'IBAN' ? label : translate(label)}
                        <input
                          name={field}
                          value={draft[field] ?? ''}
                          maxLength={maxLength}
                          required={['name', 'number', 'bank_name'].includes(field)}
                          pattern={
                            field === 'bic'
                              ? '[0-9]{9}'
                              : field === 'swift'
                                ? '[A-Z0-9]{8}([A-Z0-9]{3})?'
                                : undefined
                          }
                          onChange={(event) =>
                            editor.setDraft({
                              ...draft,
                              [field]:
                                field === 'swift'
                                  ? event.target.value.toUpperCase()
                                  : event.target.value,
                            })
                          }
                        />
                      </label>
                    ))}
                </RecordField>
              ))}
          </RecordGrid>
        </RecordSection>
      ))}
      <RecordSection title={translate('record.additional')}>
        <RecordGrid editing={!!editor}>
          <RecordField
            label={translate('counterparty.primaryForThisCurrency')}
            value={translate(account.is_primary ? 'filter.yes' : 'filter.no')}
          >
            <label className="inline-check">
              <input
                type="checkbox"
                checked={draft.is_primary}
                disabled={draft.archived}
                onChange={(event) =>
                  editor?.setDraft({ ...draft, is_primary: event.target.checked })
                }
              />
              {translate('counterparty.primaryForThisCurrency')}
            </label>
          </RecordField>
          <RecordField
            label={translate('filter.archived')}
            value={translate(account.archived ? 'filter.archived' : 'filter.active')}
          >
            <label className="inline-check">
              <input
                type="checkbox"
                checked={draft.archived}
                disabled={editor?.creation}
                onChange={(event) =>
                  editor?.setDraft({
                    ...draft,
                    archived: event.target.checked,
                    is_primary: event.target.checked ? false : draft.is_primary,
                  })
                }
              />
              {translate('filter.archived')}
            </label>
          </RecordField>
        </RecordGrid>
      </RecordSection>
    </>
  );
}
