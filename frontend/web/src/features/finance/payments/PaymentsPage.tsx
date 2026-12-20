import {
  api,
  type PaymentKind,
  type Payment,
  type PaymentDetails,
  type Counterparty,
} from '../../../shared/api/bff';
import { RecordForm, RecordFormSection, useRecordForm } from '../../../shared/ui/record/RecordForm';
import { RecordField } from '../../../shared/ui/record/RecordGrid';
import { RegistryPage } from '../../../shared/ui/RegistryPage';
import { restoreDraft } from '../../../shared/forms/restoreDraft';
import { draftStorageKey, useDraftRecovery } from '../../../shared/forms/useDraftRecovery';
import { saveErrorMessage } from '../../../shared/forms/saveError';

import { useLocalization } from '../../localization/Localization';
import { FinancialHistory } from '../history/FinancialHistory';
import { CardNavigation } from '../../../shared/ui/CardNavigation';
import { DecimalInput } from '../../../shared/ui/DecimalInput';
import type { ValidationScope, useFieldValidation } from '../../../shared/forms/fieldValidation';
import { useEffect, useRef, useState } from 'react';
import { type Session } from '../../../shared/api/session';
import { referenceLabel } from '../../../shared/references/referenceLabels';
import { CalendarDate } from '../../../shared/dates/CalendarDate';
import { DateInput } from '../../../shared/dates/DateInput';
import { CustomerSelect } from '../../counterparties/CustomerSelect';
import { BankAccountSelect } from '../../counterparties/BankAccountSelect';
import { Select } from '../../../shared/ui/Select';
import { currenciesWithCurrent } from '../currencies';
import { AutoLoadMore } from '../../../shared/ui/AutoLoadMore';
import './paymentAllocation.css';
import { PaymentAccount } from './PaymentAccount';
import { PaymentRegistry } from './PaymentRegistry';
import { formatFixed, parseFixed } from '../services/serviceCharges';
import { paymentBase, type InvoiceBalance } from './payments';
const parties: Counterparty[] = [];
const today = () => {
  const d = new Date();
  return CalendarDate.fromISO(
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  );
};
const displayDate = (s: string) => CalendarDate.fromISO(s).toDisplayString();
type Draft = Omit<Payment, 'payment_date' | 'amount_minor'> & {
  payment_date: CalendarDate | null;
  amount: string;
};
const draftOf = (p: Payment): Draft => {
  const { amount_minor, payment_date, ...rest } = p;
  return {
    ...rest,
    payment_date: CalendarDate.fromISO(payment_date),
    amount: formatFixed(amount_minor, 2).replace(/\s/g, ''),
  };
};
function empty(kind: PaymentKind): Draft {
  return {
    id: crypto.randomUUID(),
    kind,
    number: '',
    payment_date: today(),
    own_company_id: '',
    counterparty_id: '',
    own_bank_account_id: null,
    counterparty_bank_account_id: null,
    currency: 'RUB',
    amount: '',
    purpose: null,
    note: null,
    archived: false,
    revision: 0,
  };
}
export function selectedInvoices(items: PaymentDetails['allocations']) {
  return Object.fromEntries(
    items.map((a) => [a.invoice_id, formatFixed(a.amount_minor, 2).replace(/\s/g, '')]),
  );
}
export function parseAllocations(allocations: Record<string, string>, amount: number) {
  const items = [];
  let remaining = amount;
  for (const [invoice_id, text] of Object.entries(allocations)) {
    const amount_minor = parseFixed(text, 2, 9000000000000000);
    if (!amount_minor) return 'forms.enterAPositiveAmountForEachSelectedInvoice';
    remaining -= amount_minor;
    if (remaining < 0) return 'forms.theAllocatedAmountExceedsThePaymentAmount';
    items.push({ invoice_id, amount_minor });
  }
  return items;
}

export function PaymentsPage({
  route,
  active,
  session,
  onTitle,
  onSaved,
  onCancel,
}: {
  route: string;
  active: boolean;
  session: Session;
  onTitle: (s: string) => void;
  onSaved: (p: Payment) => void;
  onCancel: () => void;
}) {
  const { translate, locale } = useLocalization();
  const kind: PaymentKind = route.startsWith('/disbursements') ? 'disbursement' : 'receipt';
  const base = paymentBase(kind);
  const receipt = kind === 'receipt';
  const title = receipt ? translate('entity.receipt') : translate('entity.disbursement');
  const id = route.slice(base.length + 1);
  const creating = id === 'new';
  const registry = route === base;
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => setHistoryOpen(false), [route]);
  const [value, setValue] = useState<PaymentDetails>();
  const write = session.permissions.includes('finance.write_payments');
  const [current, setDraft] = useState<Draft>();
  const draft = write ? current : undefined;
  const [allocations, setAllocations] = useState<Record<string, string>>({});
  const [invoiceMap, setInvoiceMap] = useState<Record<string, InvoiceBalance>>({});
  const [candidates, setCandidates] = useState<InvoiceBalance[]>([]);
  const [after, setAfter] = useState<string | null>();
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const candidateRequest = useRef<AbortController | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState('');
  const [candidateFailure, setCandidateFailure] = useState('');
  const original = useRef('');
  const savedInvoices = useRef<Record<string, InvoiceBalance>>({});
  const editing = useRef(false);
  const loadedDocument = useRef('');
  editing.current = !!draft;
  const dirty = !!draft && JSON.stringify({ draft, allocations }) !== original.current;
  const storageKey = draftStorageKey(session, 'payment', `${kind}-${id || 'registry'}`);
  const recovery = useDraftRecovery({
    storageKey,
    revision: value?.payment.revision ?? 0,
    value: { draft, allocations, invoiceMap },
    dirty,
    enabled: !!draft && !loading,
    onRestore(raw) {
      const next = restoreDraft<{
        draft: unknown;
        allocations: Record<string, string>;
        invoiceMap: Record<string, InvoiceBalance>;
      }>(raw);
      const restored = restoreDraft<Draft>(next.draft, ['payment_date']);
      if (
        restored.kind !== kind ||
        typeof restored.id !== 'string' ||
        !next.allocations ||
        Object.values(next.allocations).some((x) => typeof x !== 'string')
      )
        throw new Error('Invalid draft');
      setDraft(restored);
      setAllocations(next.allocations);
      setInvoiceMap(next.invoiceMap);
    },
  });
  function edit(details: PaymentDetails) {
    const next = draftOf(details.payment);
    const selected = selectedInvoices(details.allocations);
    savedInvoices.current = invoiceMap;
    setHistoryOpen(false);
    setDraft(next);
    setAllocations(selected);
    original.current = JSON.stringify({ draft: next, allocations: selected });
  }
  useEffect(() => {
    if (!active || registry || editing.current) return;
    let cancelled = false;
    setFailure('');
    const documentKey = `${session.subject}:${session.organization_id}:${kind}:${id}`;
    if (loadedDocument.current !== documentKey) {
      setDraft(undefined);
      setValue(undefined);
      setInvoiceMap({});
      loadedDocument.current = documentKey;
    }
    // Возврат во вкладку обновляет данные в фоне, не убирая открытую карточку.
    if (creating) {
      if (!write) return;
      const d = empty(kind);
      setDraft(d);
      setAllocations({});
      original.current = JSON.stringify({ draft: d, allocations: {} });
      return;
    }
    setLoading(true);
    api('/api/v1/payments/get', session, { id })
      .then(async (r) => {
        if (cancelled) return;
        if (r.payment.kind !== kind)
          throw new Error(translate('forms.paymentNotFoundInThisSection'));
        setValue(r);
        onTitle(r.payment.number);
        const items = await Promise.all(
          r.allocations.map((a) =>
            api('/api/v1/payments/invoice-balance', session, {
              id: a.invoice_id,
            }),
          ),
        );
        if (!cancelled) setInvoiceMap(Object.fromEntries(items.map((i) => [i.invoice.id, i])));
      })
      .catch((e) => {
        if (!cancelled) setFailure(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // Workspace title changes must not reload a document being edited.
  }, [id, creating, registry, active, session, kind]);
  useEffect(() => {
    setCandidates([]);
    setAfter(null);
    setCandidateFailure('');
    setSearching(false);
    if (!draft?.own_company_id || !draft.counterparty_id) return;
    const controller = new AbortController();
    candidateRequest.current = controller;
    const timer = setTimeout(() => {
      setCandidateFailure('');
      setSearching(true);
      api(
        '/api/v1/payments/invoice-candidates',
        session,
        {
          kind: draft.kind,
          payment_id: draft.id,
          own_company_id: draft.own_company_id,
          counterparty_id: draft.counterparty_id,
          currency: draft.currency,
          query: search || undefined,
          limit: 40,
        },
        controller.signal,
      )
        .then((r) => {
          if (!controller.signal.aborted) {
            setCandidates(r.items);
            setAfter(r.next_after);
            setInvoiceMap((old) => ({
              ...old,
              ...Object.fromEntries(r.items.map((i) => [i.invoice.id, i])),
            }));
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setCandidateFailure(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    draft?.kind,
    draft?.id,
    draft?.own_company_id,
    draft?.counterparty_id,
    draft?.currency,
    search,
    session,
  ]);
  async function more() {
    const signal = candidateRequest.current?.signal;
    if (!draft || !after || searching || !signal || signal.aborted) return;
    setSearching(true);
    try {
      const r = await api(
        '/api/v1/payments/invoice-candidates',
        session,
        {
          kind: draft.kind,
          payment_id: draft.id,
          own_company_id: draft.own_company_id,
          counterparty_id: draft.counterparty_id,
          currency: draft.currency,
          query: search || undefined,
          after,
          limit: 40,
        },
        signal,
      );
      if (signal.aborted) return;
      setCandidates((old) => [...old, ...r.items]);
      setInvoiceMap((old) => ({
        ...old,
        ...Object.fromEntries(r.items.map((i) => [i.invoice.id, i])),
      }));
      setAfter(r.next_after);
    } catch (e) {
      if (!signal.aborted) setCandidateFailure((e as Error).message);
    } finally {
      if (!signal.aborted) setSearching(false);
    }
  }
  const editor = useRecordForm({
    mode: creating ? 'create' : draft ? 'edit' : 'view',
    canWrite: write,
    dirty,
    recovery,
    reset() {
      setAllocations(selectedInvoices(value?.allocations ?? []));
      setInvoiceMap(savedInvoices.current);
      setSearch('');
      setFailure('');
    },
    onCancel() {
      setDraft(undefined);
      if (creating) onCancel();
    },
    onSave: save,
    errorMessage: (error) => saveErrorMessage(error, translate('errors.request')),
  });

  function changeParties(patch: Partial<Draft>) {
    if (!draft) return;
    if (Object.keys(allocations).length) {
      setFailure(translate('payment.removeAllocationsHint'));
      return;
    }
    setDraft({ ...draft, ...patch });
    setAllocations({});
    setInvoiceMap({});
    setCandidates([]);
    setSearch('');
  }
  async function save(scope: ValidationScope, validation: ReturnType<typeof useFieldValidation>) {
    if (!draft) return false;
    setFailure('');
    const amount = parseFixed(draft.amount, 2, 9000000000000000);
    if (!amount || !draft.payment_date) {
      setFailure(translate('forms.enterThePaymentAmountAndDate'));
      return false;
    }
    const items = parseAllocations(allocations, amount);
    if (typeof items === 'string') {
      setFailure(translate(items));
      return false;
    }
    const body = validation.check(scope, '/api/v1/payments/save', {
      id: draft.id,
      kind: draft.kind,
      number: draft.number,
      payment_date: draft.payment_date.toIso(),
      own_company_id: draft.own_company_id,
      counterparty_id: draft.counterparty_id,
      own_bank_account_id: draft.own_bank_account_id,
      counterparty_bank_account_id: draft.counterparty_bank_account_id,
      currency: draft.currency,
      purpose: draft.purpose,
      note: draft.note,
      archived: draft.archived,
      expected_revision: draft.revision,
      amount_minor: amount,
      allocations: items,
    });
    if (!body) return false;
    const result = await api('/api/v1/payments/save', session, body);
    setValue(result);
    setDraft(undefined);
    setSearch('');
    onTitle(result.payment.number);
    onSaved(result.payment);
    return true;
  }
  if (registry)
    return (
      <RegistryPage className="payment-page">
        <PaymentRegistry kind={kind} active={active} session={session} />
      </RegistryPage>
    );
  const amount = draft
    ? (parseFixed(draft.amount, 2, 9000000000000000) ?? 0)
    : (value?.payment.amount_minor ?? 0);
  const allocated = draft
    ? Object.values(allocations).reduce((s, v) => s + (parseFixed(v, 2, 9000000000000000) ?? 0), 0)
    : (value?.allocated_minor ?? 0);
  const selected = draft
    ? Object.keys(allocations)
    : (value?.allocations.map((a) => a.invoice_id) ?? []);
  return (
    <RecordForm
      editor={editor}
      storageKey={storageKey}
      translate={translate}
      domainError={failure}
      className="payment-page financial-record-workbench"
      heading={{
        guide: receipt ? 'receipt' : 'disbursement',
        kind: title,
        title: creating
          ? translate(receipt ? 'forms.newReceipt' : 'forms.newDisbursement')
          : (value?.payment.number ?? title),
        status: value
          ? translate(value.payment.archived ? 'filter.archived' : 'forms.active')
          : undefined,
        metadata: value
          ? translate('forms.revisionValue', { revision: value.payment.revision })
          : undefined,
        actions: value ? (
          <button type="button" className="primary" disabled={loading} onClick={() => edit(value)}>
            {translate('shipment.edit')}
          </button>
        ) : undefined,
      }}
    >
      {failure && !draft && (
        <p role="alert" className="error">
          {failure}
        </p>
      )}
      {value && !draft && (
        <CardNavigation>
          <button type="button" aria-pressed={!historyOpen} onClick={() => setHistoryOpen(false)}>
            {translate('shipment.details')}
          </button>
          <button type="button" aria-pressed={historyOpen} onClick={() => setHistoryOpen(true)}>
            {translate('finance.history')}
          </button>
        </CardNavigation>
      )}
      {historyOpen && value && !draft ? (
        <FinancialHistory
          kind="payments"
          id={value.payment.id}
          revision={value.payment.revision}
          session={session}
        />
      ) : draft || value ? (
        <>
          <RecordFormSection editor={editor} title={translate('record.identification')}>
            <RecordField label={translate('registryField.number')} value={value?.payment.number}>
              {draft && (
                <label>
                  {translate('forms.paymentNumberRequired')}
                  <input
                    required
                    name="number"
                    value={draft.number}
                    onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                  />
                </label>
              )}
            </RecordField>
            <RecordField
              label={translate('registryField.payment_date')}
              value={value && displayDate(value.payment.payment_date)}
            >
              {draft && (
                <label>
                  {translate('forms.paymentDateRequired')}
                  <DateInput
                    required
                    value={draft.payment_date}
                    onChange={(payment_date) => setDraft({ ...draft, payment_date })}
                  />
                </label>
              )}
            </RecordField>
          </RecordFormSection>
          <RecordFormSection editor={editor} title={translate('record.parties')}>
            <RecordField
              label={translate('finance.ownCompany')}
              value={
                referenceLabel(value?.labels, value?.payment.own_company_id) ??
                translate('lookup.counterpartyUnavailable')
              }
            >
              {draft && (
                <CustomerSelect
                  required
                  ownCompany
                  label={translate('finance.ownCompany')}
                  items={parties}
                  disabled={editor.blocked}
                  value={draft.own_company_id}
                  session={session}
                  onChange={(own_company_id) =>
                    changeParties({ own_company_id, own_bank_account_id: null })
                  }
                />
              )}
            </RecordField>
            <RecordField
              label={receipt ? translate('forms.payer') : translate('shipment.recipient')}
              value={
                referenceLabel(value?.labels, value?.payment.counterparty_id) ??
                translate('lookup.counterpartyUnavailable')
              }
            >
              {draft && (
                <CustomerSelect
                  required
                  label={receipt ? translate('forms.payer') : translate('shipment.recipient')}
                  items={parties}
                  disabled={editor.blocked}
                  value={draft.counterparty_id}
                  session={session}
                  onChange={(counterparty_id) =>
                    changeParties({
                      counterparty_id,
                      counterparty_bank_account_id: null,
                    })
                  }
                />
              )}
            </RecordField>
          </RecordFormSection>
          <RecordFormSection editor={editor} title={translate('record.paymentTerms')}>
            <RecordField label={translate('registryField.amount')} value={formatFixed(amount, 2)}>
              {draft && (
                <label>
                  {translate('forms.amountRequired')}
                  <DecimalInput
                    required
                    name="amount_minor"
                    precision={2}
                    value={draft.amount}
                    onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                  />
                </label>
              )}
            </RecordField>
            <RecordField
              label={translate('registryField.currency')}
              value={value?.payment.currency}
            >
              {draft && (
                <Select
                  label={translate('registryField.currency')}
                  searchable
                  value={draft.currency}
                  options={currenciesWithCurrent(draft.currency, locale)}
                  onChange={(currency) =>
                    changeParties({
                      currency,
                      own_bank_account_id: null,
                      counterparty_bank_account_id: null,
                    })
                  }
                />
              )}
            </RecordField>
            <RecordField
              label={translate('finance.ownBankAccount')}
              value={
                value?.payment.own_bank_account_id && (
                  <PaymentAccount
                    session={session}
                    owner={value.payment.own_company_id}
                    id={value.payment.own_bank_account_id}
                  />
                )
              }
            >
              {draft && (
                <BankAccountSelect
                  owner={draft.own_company_id}
                  label={translate('finance.ownBankAccount')}
                  value={draft.own_bank_account_id}
                  currency={draft.currency}
                  session={session}
                  onChange={(own_bank_account_id) => setDraft({ ...draft, own_bank_account_id })}
                />
              )}
            </RecordField>
            <RecordField
              label={
                receipt
                  ? translate('forms.payerBankAccount')
                  : translate('forms.recipientBankAccount')
              }
              value={
                value?.payment.counterparty_bank_account_id && (
                  <PaymentAccount
                    session={session}
                    owner={value.payment.counterparty_id}
                    id={value.payment.counterparty_bank_account_id}
                  />
                )
              }
            >
              {draft && (
                <BankAccountSelect
                  owner={draft.counterparty_id}
                  label={
                    receipt
                      ? translate('forms.payerBankAccount')
                      : translate('forms.recipientBankAccount')
                  }
                  value={draft.counterparty_bank_account_id}
                  currency={draft.currency}
                  session={session}
                  onChange={(counterparty_bank_account_id) =>
                    setDraft({ ...draft, counterparty_bank_account_id })
                  }
                />
              )}
            </RecordField>
          </RecordFormSection>
          <RecordFormSection editor={editor} title={translate('record.additional')}>
            <RecordField
              label={translate('forms.paymentPurpose')}
              value={value?.payment.purpose}
              span="full"
            >
              {draft && (
                <label>
                  {translate('forms.paymentPurpose')}
                  <textarea
                    name="purpose"
                    value={draft.purpose ?? ''}
                    onChange={(e) => setDraft({ ...draft, purpose: e.target.value || null })}
                  />
                </label>
              )}
            </RecordField>
            <RecordField label={translate('shipment.note')} value={value?.payment.note} span="full">
              {draft && (
                <label>
                  {translate('shipment.note')}
                  <textarea
                    name="note"
                    value={draft.note ?? ''}
                    onChange={(e) => setDraft({ ...draft, note: e.target.value || null })}
                  />
                </label>
              )}
            </RecordField>
            <RecordField
              label={translate('registryField.archived')}
              value={
                value && translate(value.payment.archived ? 'filter.archived' : 'filter.active')
              }
              span="full"
            >
              {draft && (
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={draft.archived}
                    onChange={(e) => setDraft({ ...draft, archived: e.target.checked })}
                  />
                  {translate('filter.archived')}
                </label>
              )}
            </RecordField>
          </RecordFormSection>
          {draft ? (
            <section className="payment-allocation">
              <div className="section-heading">
                <h2>{translate('forms.invoiceAllocations')}</h2>
                <span>
                  {translate('forms.unallocatedPrefix')}{' '}
                  <strong>
                    {formatFixed(amount - allocated, 2)} {draft.currency}
                  </strong>
                </span>
              </div>
              {draft.archived && <p className="hint">{translate('payment.archivedHint')}</p>}
              {selected.length > 0 && (
                <table className="payment-allocation-table">
                  <thead>
                    <tr>
                      <th>{translate('registryField.invoice_number')}</th>
                      <th>{translate('forms.paymentAmount')}</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {selected.map((id, index) => (
                      <tr key={id}>
                        <td>
                          {invoiceMap[id]
                            ? translate('finance.invoiceNumberDate', {
                                number: invoiceMap[id].invoice.number,
                                date: displayDate(invoiceMap[id].invoice.invoice_date),
                              })
                            : id}
                        </td>
                        <td>
                          <DecimalInput
                            name={`allocations.${index}.amount_minor`}
                            aria-label={translate('forms.paymentForInvoice', {
                              number: invoiceMap[id]?.invoice.number ?? id,
                            })}
                            required
                            precision={2}
                            value={allocations[id]}
                            onChange={(e) =>
                              setAllocations({ ...allocations, [id]: e.target.value })
                            }
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() =>
                              setAllocations((old) =>
                                Object.fromEntries(
                                  Object.entries(old).filter(([key]) => key !== id),
                                ),
                              )
                            }
                          >
                            {translate('shipment.remove')}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {draft.own_company_id && draft.counterparty_id ? (
                <>
                  <label>
                    {translate('forms.searchByInvoiceNumber')}
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={translate('forms.partOfTheNumber')}
                    />
                  </label>
                  {candidateFailure && (
                    <p className="error" role="alert">
                      {candidateFailure}
                    </p>
                  )}
                  <table className="payment-allocation-table">
                    <thead>
                      <tr>
                        <th>
                          {receipt
                            ? translate('forms.outgoingInvoice')
                            : translate('forms.incomingInvoice')}
                        </th>
                        <th>{translate('registryField.amount')}</th>
                        <th>{translate('registryField.outstanding_minor')}</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {candidates
                        .filter((i) => !(i.invoice.id in allocations))
                        .map((i) => (
                          <tr key={i.invoice.id}>
                            <td>
                              № {i.invoice.number}
                              {translate('ui.datePrefix')}
                              {displayDate(i.invoice.invoice_date)}
                            </td>
                            <td>{formatFixed(i.invoice.total_minor, 2)}</td>
                            <td>{formatFixed(i.outstanding_minor, 2)}</td>
                            <td>
                              <button
                                type="button"
                                disabled={i.outstanding_minor <= 0}
                                onClick={() =>
                                  setAllocations({
                                    ...allocations,
                                    [i.invoice.id]: formatFixed(
                                      Math.min(
                                        Math.max(amount - allocated, 0),
                                        i.outstanding_minor,
                                      ),
                                      2,
                                    ).replace(/\s/g, ''),
                                  })
                                }
                              >
                                {translate('forms.add')}
                              </button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  {!searching && !candidates.length && (
                    <p className="empty-state">{translate('forms.noMatchingInvoicesFound')}</p>
                  )}
                  <AutoLoadMore
                    enabled={!!after}
                    loading={searching}
                    failed={!!candidateFailure}
                    onLoad={more}
                  />
                </>
              ) : (
                <p className="hint">{translate('forms.paymentPartiesHint')}</p>
              )}
            </section>
          ) : value ? (
            <>
              <dl className="payment-amounts">
                <div>
                  <dt>
                    {receipt
                      ? translate('forms.receiptAmount')
                      : translate('forms.disbursementAmount')}
                  </dt>
                  <dd>
                    {formatFixed(amount, 2)} <span>{value.payment.currency}</span>
                  </dd>
                </div>
                <div>
                  <dt>{translate('forms.allocated')}</dt>
                  <dd>
                    {formatFixed(allocated, 2)} <span>{value.payment.currency}</span>
                  </dd>
                </div>
                <div>
                  <dt>{translate('forms.unallocatedLabel')}</dt>
                  <dd>
                    {formatFixed(value.unallocated_minor, 2)} <span>{value.payment.currency}</span>
                  </dd>
                </div>
              </dl>
              <h2>{translate('forms.allocatedInvoices')}</h2>
              <table className="payment-allocation-table">
                <thead>
                  <tr>
                    <th>{translate('registryField.invoice_number')}</th>
                    <th>{translate('forms.paymentAmount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {value.allocations.map((a) => (
                    <tr key={a.invoice_id}>
                      <td>
                        <a
                          className="link"
                          href={`#/${receipt ? 'outgoing' : 'incoming'}-invoices/${a.invoice_id}`}
                        >
                          {invoiceMap[a.invoice_id]
                            ? translate('finance.invoiceNumberDate', {
                                number: invoiceMap[a.invoice_id].invoice.number,
                                date: displayDate(invoiceMap[a.invoice_id].invoice.invoice_date),
                              })
                            : translate('forms.openInvoice')}
                        </a>
                      </td>
                      <td>
                        {formatFixed(a.amount_minor, 2)} {value.payment.currency}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!value.allocations.length && (
                <p className="empty-state">{translate('forms.paymentUnallocated')}</p>
              )}
            </>
          ) : null}
        </>
      ) : loading ? (
        <p>{translate('filter.loading')}</p>
      ) : null}
    </RecordForm>
  );
}
