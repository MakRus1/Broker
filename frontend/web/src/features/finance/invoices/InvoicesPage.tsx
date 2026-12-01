import {
  RecordFields,
  RecordHeading,
  RecordSection,
  RecordActions,
} from '../../../shared/ui/record/RecordLayout';

import { RecordPage } from '../../../shared/ui/record/RecordPage';
import { RegistryPage } from '../../../shared/ui/RegistryPage';
import { RelatedCreationHint, useRelatedRequests } from '../../../shared/forms/RelatedCreation';
import { restoreDraft } from '../../../shared/forms/restoreDraft';
import { draftStorageKey, useDraftRecovery } from '../../../shared/forms/useDraftRecovery';
import { DraftRecovery } from '../../../shared/ui/record/DraftRecovery';
import { saveErrorMessage } from '../../../shared/forms/saveError';

import { useLocalization } from '../../localization/Localization';
import { openServiceCharge } from '../services/ServiceChargePage';
import { FinancialHistory } from '../history/FinancialHistory';
import { CardNavigation } from '../../../shared/ui/CardNavigation';
import { InvoicePdfButton } from './print/InvoicePdfButton';
import { serviceChargeRow } from '../services/serviceChargeRow';
import { ServiceChargeEditor, newCharge } from '../services/ServiceChargeEditor';
import { InvoiceSettlement } from './InvoiceSettlement';
import { InvoiceRegistry } from './InvoiceRegistry';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { request } from '../../../shared/api/http';
import { type Session } from '../../../shared/api/session';
import { ReferenceName } from '../../../shared/references/referenceNames';
import { CustomerSelect, type Counterparty } from '../../counterparties/CustomerSelect';
import type { Contract } from '../../contracts/ContractsPage';
import { BankAccountSelect } from '../../counterparties/BankAccountSelect';
import { CalendarDate } from '../../../shared/dates/CalendarDate';
import { DateInput } from '../../../shared/dates/DateInput';
import { Select } from '../../../shared/ui/Select';
import { AutoLoadMore } from '../../../shared/ui/AutoLoadMore';
import { ServiceChargeLookup } from './ServiceChargeLookup';
import { Dialog, useDiscardConfirmation } from '../../../shared/ui/Dialog';
import { useFieldValidation } from '../../../shared/forms/fieldValidation';
import { currenciesWithCurrent } from '../currencies';
import { formatFixed, type ServiceCharge } from '../services/serviceCharges';
import {
  invoiceRegistry,
  type Invoice,
  type InvoiceDetails,
  type InvoiceDirection,
} from './invoices';

type Draft = Omit<Invoice, 'invoice_date' | 'due_date'> & {
  invoice_date: CalendarDate | null;
  due_date: CalendarDate | null;
};
const dateLabel = (value: string | null) =>
  value ? CalendarDate.fromISO(value).toDisplayString() : '—';
const emptyParties: Counterparty[] = [];
const today = () => {
  const d = new Date();
  return CalendarDate.fromISO(
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  );
};
function newInvoice(direction: InvoiceDirection): Draft {
  return {
    id: crypto.randomUUID(),
    direction,
    number: '',
    invoice_date: today(),
    due_date: null,
    own_company_id: '',
    counterparty_id: '',
    own_bank_account_id: null,
    counterparty_bank_account_id: null,
    contract_id: null,
    currency: 'RUB',
    note: null,
    archived: false,
    revision: 0,
    net_minor: 0,
    vat_minor: 0,
    total_minor: 0,
  };
}
function draftOf(value: Invoice): Draft {
  return {
    ...value,
    invoice_date: CalendarDate.fromISO(value.invoice_date),
    due_date: value.due_date ? CalendarDate.fromISO(value.due_date) : null,
  };
}

export function InvoicesPage({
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
  onTitle: (title: string) => void;
  onSaved: (value: Invoice) => void;
  onCancel: () => void;
}) {
  const { translate, locale } = useLocalization();
  const direction: InvoiceDirection = route.startsWith('/incoming-invoices')
    ? 'incoming'
    : 'outgoing';
  const base = invoiceRegistry(direction);
  const id = route.split('/')[2];
  const creating = id === 'new';
  const related = useRelatedRequests()?.pending.get(route);
  const relatedInvoice = related?.kind === 'invoice' ? related : undefined;
  const creationId = relatedInvoice ? route.split('/')[3] : undefined;
  const sourceEntry = creating && !relatedInvoice ? route.split('/')[3] : undefined;
  const registry = !id;
  const read = session.permissions.includes('finance.read_invoices');
  const write = session.permissions.includes('finance.write_invoices');
  const [paidReadOnly, setPaidReadOnly] = useState<boolean>();
  const [newService, setNewService] = useState<ServiceCharge | ReturnType<typeof newCharge>>();
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => setHistoryOpen(false), [route]);
  const [details, setDetails] = useState<InvoiceDetails>();
  const [draft, setDraft] = useState<Draft>();
  const [selected, setSelected] = useState<ServiceCharge[]>([]);
  const [candidates, setCandidates] = useState<ServiceCharge[]>([]);
  const [candidateAfter, setCandidateAfter] = useState<string | null>(null);
  const [candidateLoading, setCandidateLoading] = useState(false);
  const [candidateFailure, setCandidateFailure] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [version, setVersion] = useState(0);
  const baseline = useRef('');
  const paymentDelay = useRef<number | null>(null);
  const automaticDue = useRef(creating);
  const { confirmDiscard, confirmation } = useDiscardConfirmation();
  const dirty =
    !!draft && JSON.stringify({ draft, selected: selected.map((x) => x.id) }) !== baseline.current;
  const storageKey = draftStorageKey(
    session,
    'invoice',
    creating ? `${direction}-new-${creationId ?? sourceEntry ?? ''}` : (id ?? 'registry'),
  );
  const recovery = useDraftRecovery({
    storageKey,
    revision: details?.invoice.revision ?? 0,
    value: {
      draft,
      selected,
      automaticDue: automaticDue.current,
      paymentDelay: paymentDelay.current,
    },
    dirty,
    enabled: !!draft && write && !paidReadOnly && !loading,
    onRestore(raw) {
      const next = restoreDraft<{
        draft: unknown;
        selected: ServiceCharge[];
        automaticDue: boolean;
        paymentDelay: number | null;
      }>(raw);
      const restored = restoreDraft<Draft>(next.draft, ['invoice_date', 'due_date']);
      if (
        restored.direction !== direction ||
        typeof restored.id !== 'string' ||
        !Array.isArray(next.selected)
      )
        throw new Error('Invalid draft');
      setDraft(restored);
      setSelected(next.selected);
      automaticDue.current = next.automaticDue;
      paymentDelay.current = next.paymentDelay;
    },
  });
  const validation = useFieldValidation();
  useEffect(() => {
    const refresh = () => {
      if (!dirty && !newService) setVersion((old) => old + 1);
    };
    window.addEventListener('finance-charges-changed', refresh);
    return () => window.removeEventListener('finance-charges-changed', refresh);
  }, [dirty, newService]);
  const setBaseline = (d: Draft, charges: ServiceCharge[]) => {
    baseline.current = JSON.stringify({ draft: d, selected: charges.map((x) => x.id) });
  };
  useEffect(() => {
    if (!read) return;
    const controller = new AbortController();
    setLoading(true);
    setFailure('');
    if (creating) {
      setDraft(undefined);
      void (async () => {
        const d = {
          ...newInvoice(direction),
          ...(relatedInvoice?.defaults ?? {}),
          ...(creationId ? { id: creationId } : {}),
        };
        let services: ServiceCharge[] = [];
        if (sourceEntry) {
          const { charge } = await request<{ charge: ServiceCharge }>(
            '/api/v1/service-charges/get',
            session,
            { id: sourceEntry },
            controller.signal,
          );
          if (charge.archived || (charge.direction === 'income') !== (direction === 'outgoing'))
            throw new Error(translate('forms.thisServiceChargeIsNotEligibleForThisInvoice'));
          d.counterparty_id = charge.counterparty_id;
          d.currency = charge.invoice_currency;
          d.contract_id = charge.contract_id;
          services = [charge];
        }
        if (d.contract_id) {
          const { contract } = await request<{ contract: Contract }>(
            '/api/v1/contracts/get',
            session,
            { id: d.contract_id },
            controller.signal,
          );
          paymentDelay.current = contract.payment_delay_days;
          if (contract.payment_delay_days !== null && d.invoice_date)
            d.due_date = d.invoice_date.addDays(contract.payment_delay_days);
          d.own_company_id = contract.own_company_id;
          d.own_bank_account_id = contract.own_bank_account_id;
          d.counterparty_bank_account_id = contract.counterparty_bank_account_id;
        }
        if (controller.signal.aborted) return;
        setDraft(d);
        setSelected(services);
        setBaseline(d, services);
      })()
        .catch((e) => {
          if (!controller.signal.aborted) setFailure(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
      return () => controller.abort();
    }
    if (registry) {
      setLoading(false);
      return;
    }
    {
      request<InvoiceDetails>('/api/v1/invoices/get', session, { id }, controller.signal)
        .then((r) => {
          if (!controller.signal.aborted) {
            setDetails(r);
            automaticDue.current = false;
            setDraft(undefined);
            onTitle(r.invoice.number);
          }
        })
        .catch((e) => {
          if (!controller.signal.aborted) setFailure(e.message);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }
    return () => controller.abort();
    // onTitle updates workspace state; it is deliberately not a loading dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, sourceEntry, creationId, direction, read, session, version]);
  useEffect(() => {
    if (!active || !dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active, dirty]);
  useEffect(() => {
    setCandidates([]);
    setCandidateAfter(null);
    setCandidateFailure('');
    if (!draft?.counterparty_id) return;
    const controller = new AbortController();
    setCandidateLoading(true);
    request<{ items: ServiceCharge[]; next_after: string | null }>(
      '/api/v1/invoices/service-charge-candidates',
      session,
      {
        direction,
        counterparty_id: draft.counterparty_id,
        currency: draft.currency,
        contract_id: draft.contract_id,
        invoice_id: creating ? null : draft.id,
        after: null,
        limit: 50,
      },
      controller.signal,
    )
      .then((r) => {
        if (!controller.signal.aborted) {
          setCandidates(r.items);
          setCandidateAfter(r.next_after);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setCandidateFailure(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setCandidateLoading(false);
      });
    return () => controller.abort();
  }, [
    draft?.counterparty_id,
    draft?.currency,
    draft?.contract_id,
    draft?.id,
    creating,
    direction,
    session,
  ]);
  async function moreCandidates() {
    if (!draft || !candidateAfter || candidateLoading) return;
    setCandidateLoading(true);
    setCandidateFailure('');
    try {
      const r = await request<{ items: ServiceCharge[]; next_after: string | null }>(
        '/api/v1/invoices/service-charge-candidates',
        session,
        {
          direction,
          counterparty_id: draft.counterparty_id,
          currency: draft.currency,
          contract_id: draft.contract_id,
          invoice_id: creating ? null : draft.id,
          after: candidateAfter,
          limit: 50,
        },
      );
      setCandidates((old) => [...old, ...r.items]);
      setCandidateAfter(r.next_after);
    } catch (e) {
      setCandidateFailure((e as Error).message);
    } finally {
      setCandidateLoading(false);
    }
  }
  function cancel() {
    confirmDiscard(dirty, () => {
      recovery.discard();
      setFailure('');
      validation.reset();
      if (creating) onCancel();
      else setDraft(undefined);
    });
  }

  function changeParties(changes: Partial<Draft>) {
    if (!draft) return;
    if (changes.contract_id === null) {
      paymentDelay.current = null;
      if (automaticDue.current) changes = { ...changes, due_date: null };
    }
    setDraft({ ...draft, ...changes });
    if (
      (changes.counterparty_id !== undefined &&
        changes.counterparty_id !== draft.counterparty_id) ||
      (changes.currency !== undefined && changes.currency !== draft.currency) ||
      (changes.contract_id !== undefined && changes.contract_id !== draft.contract_id)
    )
      setSelected([]);
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft || busy || recovery.candidate) return;
    if (!e.currentTarget.checkValidity()) return;
    setBusy(true);
    setFailure('');
    try {
      const { revision, net_minor, vat_minor, total_minor, ...body } = draft;
      const r = await request<InvoiceDetails>('/api/v1/invoices/save', session, {
        ...body,
        number: creating && !draft.number.trim() ? null : draft.number,
        invoice_date: draft.invoice_date?.toString(),
        due_date: draft.due_date?.toString() ?? null,
        expected_revision: revision,
        service_charge_ids: selected.map((x) => x.id),
      });
      setDetails(r);
      setDraft(undefined);
      recovery.markSaved();
      onSaved(r.invoice);
    } catch (e) {
      setFailure(saveErrorMessage(e, translate('errors.request')));
    } finally {
      setBusy(false);
    }
  }
  if (!read) return <p className="hint">{translate('forms.youDoNotHaveAccessToInvoices')}</p>;
  const value = details?.invoice;
  const canEditServices =
    paidReadOnly === false &&
    !value?.archived &&
    write &&
    session.permissions.includes('finance.write_service_charges');
  const canOpenServiceEditor =
    session.permissions.includes('finance.read_service_charges') && !newService;
  const Page = registry ? RegistryPage : RecordPage;
  return (
    <Page
      className={`invoices-page${registry ? '' : ' financial-record-workbench'}`}
      data-dirty={dirty}
      data-busy={busy}
    >
      {confirmation}
      {registry ? (
        <InvoiceRegistry direction={direction} active={active} session={session} />
      ) : (
        <>
          {write && !loading && !paidReadOnly && <DraftRecovery recovery={recovery} />}
          <RecordHeading
            guide="invoice"
            kind={translate(
              direction === 'incoming' ? 'forms.incomingINVOICE' : 'forms.outgoingINVOICE',
            )}
            title={
              creating
                ? translate('entity.newInvoice')
                : (value?.number ?? translate('entity.invoice'))
            }
            status={
              value ? translate(value.archived ? 'filter.archived' : 'filter.active') : undefined
            }
            metadata={
              value
                ? `${translate('forms.revisionValue', { revision: value.revision })}${paidReadOnly ? translate('forms.hasPaymentsReadOnly') : ''}`
                : undefined
            }
            mode={draft ? translate(creating ? 'record.creating' : 'record.editing') : undefined}
            actions={
              <>
                {value && !draft && direction === 'outgoing' && (
                  <InvoicePdfButton invoice={value} session={session} />
                )}
                {value && !draft && write && (
                  <button
                    className="primary"
                    disabled={paidReadOnly !== false}
                    title={
                      paidReadOnly
                        ? translate('forms.thisInvoiceHasPaymentsAndIsReadOnly')
                        : undefined
                    }
                    onClick={() => {
                      const d = draftOf(value);
                      setDraft(d);
                      setSelected(details.charges);
                      setBaseline(d, details.charges);
                    }}
                  >
                    {translate('shipment.edit')}
                  </button>
                )}
              </>
            }
          />
          {value && !draft && (
            <CardNavigation>
              <button
                type="button"
                aria-pressed={!historyOpen}
                onClick={() => setHistoryOpen(false)}
              >
                {translate('shipment.details')}
              </button>
              <button
                type="button"
                aria-pressed={historyOpen}
                disabled={!!newService}
                onClick={() => setHistoryOpen(true)}
              >
                {translate('finance.history')}
              </button>
            </CardNavigation>
          )}
          {historyOpen && value && !draft ? (
            <FinancialHistory
              kind="invoices"
              id={value.id}
              revision={value.revision}
              session={session}
            />
          ) : draft ? (
            <form
              data-recovery-key={storageKey}
              data-dirty={dirty}
              data-busy={busy}
              data-validation-attempted={validation.attempted}
              className="record-editor-form document-editor"
              noValidate
              onSubmit={save}
              onInvalid={validation.onInvalid}
              onInput={validation.onInput}
            >
              <RelatedCreationHint route={route} />
              <>
                <fieldset disabled={busy || !!recovery.candidate} className="draft-recovery-fields">
                  <RecordSection title={translate('record.identification')}>
                    <RecordFields>
                      <label>
                        {translate('registryField.invoiceNumber')}
                        <input
                          required={!creating}
                          placeholder={creating ? translate('finance.automaticOnSave') : undefined}
                          maxLength={100}
                          value={draft.number}
                          onChange={(e) => setDraft({ ...draft, number: e.target.value })}
                        />
                      </label>
                      <label>
                        {translate('registryField.invoice_date')}
                        <DateInput
                          required
                          value={draft.invoice_date}
                          onChange={(invoice_date) =>
                            setDraft({
                              ...draft,
                              invoice_date,
                              due_date:
                                automaticDue.current && paymentDelay.current !== null
                                  ? (invoice_date?.addDays(paymentDelay.current) ?? null)
                                  : draft.due_date,
                            })
                          }
                        />
                      </label>
                    </RecordFields>
                  </RecordSection>
                  <RecordSection title={translate('record.parties')}>
                    <RecordFields>
                      <CustomerSelect
                        required
                        label={translate('finance.ownCompany')}
                        items={emptyParties}
                        disabled={busy}
                        ownCompany
                        value={draft.own_company_id}
                        session={session}
                        onChange={(own_company_id) =>
                          changeParties({
                            own_company_id,
                            own_bank_account_id: null,
                            contract_id: null,
                          })
                        }
                      />
                      <CustomerSelect
                        required
                        label={translate('registryField.counterparty_id')}
                        items={emptyParties}
                        disabled={busy || !!relatedInvoice}
                        value={draft.counterparty_id}
                        session={session}
                        onChange={(counterparty_id) =>
                          changeParties({
                            counterparty_id,
                            counterparty_bank_account_id: null,
                            contract_id: null,
                          })
                        }
                      />
                    </RecordFields>
                  </RecordSection>
                  <RecordSection title={translate('record.paymentTerms')}>
                    <RecordFields>
                      <Select
                        label={translate('registryField.currency')}
                        disabled={busy || !!relatedInvoice}
                        value={draft.currency}
                        searchable
                        options={currenciesWithCurrent(draft.currency, locale)}
                        onChange={(currency) =>
                          changeParties({
                            currency,
                            own_bank_account_id: null,
                            counterparty_bank_account_id: null,
                            contract_id: null,
                          })
                        }
                      />
                      <ServiceChargeLookup<Contract>
                        kind="contracts"
                        label={translate('registryField.contract_id')}
                        value={draft.contract_id ?? ''}
                        session={session}
                        counterparty={draft.counterparty_id}
                        ownCompany={draft.own_company_id}
                        currency={draft.currency}
                        disabled={busy || !!relatedInvoice || !draft.counterparty_id}
                        onChange={(contract) => {
                          paymentDelay.current = contract?.payment_delay_days ?? null;
                          changeParties({
                            ...(automaticDue.current
                              ? {
                                  due_date:
                                    paymentDelay.current !== null
                                      ? (draft.invoice_date?.addDays(paymentDelay.current) ?? null)
                                      : null,
                                }
                              : {}),
                            contract_id: contract?.id ?? null,
                            ...(contract
                              ? {
                                  own_company_id: contract.own_company_id,
                                  currency: contract.currency,
                                  own_bank_account_id: contract.own_bank_account_id,
                                  counterparty_bank_account_id:
                                    contract.counterparty_bank_account_id,
                                }
                              : {}),
                          });
                        }}
                      />
                      <BankAccountSelect
                        label={translate('finance.ownBankAccount')}
                        owner={draft.own_company_id}
                        value={draft.own_bank_account_id}
                        currency={draft.currency}
                        session={session}
                        onChange={(own_bank_account_id) =>
                          setDraft({ ...draft, own_bank_account_id })
                        }
                      />
                      <BankAccountSelect
                        label={translate('finance.counterpartyBankAccount')}
                        owner={draft.counterparty_id}
                        value={draft.counterparty_bank_account_id}
                        currency={draft.currency}
                        session={session}
                        onChange={(counterparty_bank_account_id) =>
                          setDraft({ ...draft, counterparty_bank_account_id })
                        }
                      />
                      <label>
                        {translate('finance.dueDate')}
                        <DateInput
                          value={draft.due_date}
                          onChange={(due_date) => {
                            automaticDue.current = false;
                            setDraft({ ...draft, due_date });
                          }}
                        />
                      </label>
                    </RecordFields>
                  </RecordSection>
                  <section className="invoice-lines">
                    <div className="section-heading">
                      <h2>{translate('nav.serviceCharges')}</h2>
                      {session.permissions.includes('finance.write_service_charges') && (
                        <button
                          type="button"
                          disabled={busy || !!newService || !draft.counterparty_id}
                          onClick={() =>
                            setNewService({
                              ...newCharge(
                                { shipment_id: null, transportation_id: null },
                                draft.direction === 'outgoing' ? 'income' : 'expense',
                              ),
                              counterparty_id: draft.counterparty_id,
                              contract_id: draft.contract_id,
                              currency: draft.currency,
                              invoice_currency: draft.currency,
                            })
                          }
                        >
                          {translate('forms.createServiceCharge')}
                        </button>
                      )}
                    </div>
                    <p className="hint">{translate('invoice.matchingChargesHint')}</p>
                    {selected.map((charge) => (
                      <div className="invoice-charge" key={charge.id}>
                        <div>
                          <strong>{charge.label_name}</strong>
                          <span>
                            <ReferenceName
                              session={session}
                              kind="counterparties"
                              id={charge.counterparty_id}
                            />
                          </span>
                        </div>
                        <span>
                          {formatFixed(charge.invoice_total_minor, 2)} {charge.invoice_currency}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelected(selected.filter((x) => x.id !== charge.id))}
                        >
                          {translate('shipment.remove')}
                        </button>
                      </div>
                    ))}
                    <div className="invoice-services-footer">
                      <details className="invoice-service-picker" open={!selected.length}>
                        <summary>{translate('forms.addServiceCharges')}</summary>
                        {candidates
                          .filter((x) => !selected.some((y) => y.id === x.id))
                          .map((charge) => (
                            <label className="invoice-candidate" key={charge.id}>
                              <input
                                type="checkbox"
                                checked={false}
                                onChange={() => setSelected([...selected, charge])}
                              />
                              <span>
                                <strong>{charge.label_name}</strong>
                                <small>
                                  {charge.transportation_id
                                    ? translate('registryValue.unit.transportation')
                                    : translate('registryField.shipment_id')}{' '}
                                  ·{' '}
                                  {charge.note ?? (
                                    <ReferenceName
                                      session={session}
                                      kind="counterparties"
                                      id={charge.counterparty_id}
                                    />
                                  )}
                                </small>
                              </span>
                              <span>
                                {formatFixed(charge.invoice_total_minor, 2)}{' '}
                                {charge.invoice_currency}
                              </span>
                            </label>
                          ))}
                        {candidateFailure && (
                          <p className="error" role="alert">
                            {candidateFailure}
                          </p>
                        )}
                        {!candidateLoading && !candidates.length && (
                          <p className="hint">{translate('forms.noServiceChargesAvailable')}</p>
                        )}
                        <AutoLoadMore
                          enabled={!!candidateAfter}
                          loading={candidateLoading}
                          onLoad={moreCandidates}
                        />
                      </details>
                      <p className="invoice-total">
                        {translate('forms.totalInclVAT')}{' '}
                        <strong>
                          {formatFixed(
                            selected.reduce((n, x) => n + BigInt(x.invoice_total_minor), 0n),
                            2,
                          )}{' '}
                          {draft.currency}
                        </strong>
                      </p>
                    </div>
                  </section>
                  <RecordSection title={translate('record.additional')}>
                    <label>
                      {translate('shipment.note')}
                      <textarea
                        maxLength={4000}
                        value={draft.note ?? ''}
                        onChange={(e) => setDraft({ ...draft, note: e.target.value || null })}
                      />
                    </label>
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={draft.archived}
                        onChange={(e) => setDraft({ ...draft, archived: e.target.checked })}
                      />
                      {translate('filter.archived')}
                    </label>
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
                    : translate(creating ? 'record.creating' : 'record.editing')
                }
              >
                <button type="button" disabled={busy} onClick={cancel}>
                  {translate('action.cancel')}
                </button>
                <button
                  type="submit"
                  className="primary"
                  disabled={busy || !!newService || !!recovery.candidate}
                >
                  {busy
                    ? translate('shipment.saving')
                    : translate(relatedInvoice ? 'related.createAndSelect' : 'action.save')}
                </button>
              </RecordActions>
            </form>
          ) : (
            value && (
              <>
                <InvoiceSettlement
                  onReadOnly={setPaidReadOnly}
                  id={value.id}
                  revision={value.revision}
                  active={active}
                  session={session}
                />
                <dl className="invoice-details">
                  <div>
                    <dt>{translate('forms.ownLegalEntityLabel')}</dt>
                    <dd>
                      <ReferenceName
                        session={session}
                        kind="counterparties"
                        id={value.own_company_id}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>{translate('registryField.counterparty_id')}</dt>
                    <dd>
                      <ReferenceName
                        session={session}
                        kind="counterparties"
                        id={value.counterparty_id}
                      />
                    </dd>
                  </div>
                  <div>
                    <dt>{translate('registryField.invoice_date')}</dt>
                    <dd>{dateLabel(value.invoice_date)}</dd>
                  </div>
                  <div>
                    <dt>{translate('registryField.due_date')}</dt>
                    <dd>{dateLabel(value.due_date)}</dd>
                  </div>
                  <div>
                    <dt>{translate('registryField.contract_id')}</dt>
                    <dd>
                      {value.contract_id ? (
                        <ReferenceName session={session} kind="contracts" id={value.contract_id} />
                      ) : (
                        '—'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>{translate('registryField.currency')}</dt>
                    <dd>{value.currency}</dd>
                  </div>
                </dl>
                <section className="invoice-lines">
                  <div className="section-heading">
                    <h2>{translate('nav.serviceCharges')}</h2>
                    {canEditServices && !newService && (
                      <button
                        onClick={() =>
                          setNewService({
                            ...newCharge(
                              { shipment_id: null, transportation_id: null },
                              value.direction === 'outgoing' ? 'income' : 'expense',
                            ),
                            counterparty_id: value.counterparty_id,
                            contract_id: value.contract_id,
                            currency: value.currency,
                            invoice_currency: value.currency,
                          })
                        }
                      >
                        {translate('forms.addNewServiceCharge')}
                      </button>
                    )}
                  </div>
                  {newService && (
                    <ServiceChargeEditor
                      initial={newService}
                      readOnly={!canEditServices}
                      session={session}
                      customers={emptyParties}
                      invoice={value}
                      onCancel={() => {
                        setNewService(undefined);
                        setVersion((v) => v + 1);
                      }}
                      onSaved={() => {
                        setNewService(undefined);
                        setVersion((v) => v + 1);
                      }}
                    />
                  )}
                  {!details.charges.length && !newService && (
                    <p className="empty-state">{translate('finance.noServicesYet')}</p>
                  )}
                  <div className="invoice-services-table-wrap">
                    <table className="invoice-services-table">
                      <thead>
                        <tr>
                          <th>{translate('entity.serviceCharge')}</th>
                          <th>{translate('finance.net')}</th>
                          <th>{translate('registryField.vat_mode')}</th>
                          <th>{translate('registryField.total_minor')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {details.charges.map((charge) => (
                          <tr
                            key={charge.id}
                            {...serviceChargeRow(
                              charge,
                              canOpenServiceEditor ? openServiceCharge : undefined,
                              !canEditServices,
                              locale,
                            )}
                          >
                            <td>
                              <strong>{charge.label_name}</strong>
                              {(charge.transportation_id || charge.shipment_id) && (
                                <a
                                  className="link service-secondary"
                                  href={
                                    '#/' +
                                    (charge.transportation_id
                                      ? 'transportations/' + charge.transportation_id
                                      : 'shipments/' + charge.shipment_id)
                                  }
                                >
                                  {charge.transportation_id
                                    ? translate('finance.openTransportation')
                                    : translate('finance.openShipment')}
                                </a>
                              )}
                            </td>
                            <td>{formatFixed(charge.invoice_net_minor, 2)}</td>
                            <td>{formatFixed(charge.invoice_vat_minor, 2)}</td>
                            <td>
                              <strong>
                                {formatFixed(charge.invoice_total_minor, 2)} {value.currency}
                              </strong>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="invoice-total">
                    {translate('forms.exclVAT')} {formatFixed(value.net_minor, 2)} ·{' '}
                    {translate('registryField.vat_minor')}: {formatFixed(value.vat_minor, 2)}
                    <br />
                    {translate('forms.total')}{' '}
                    <strong>
                      {formatFixed(value.total_minor, 2)} {value.currency}
                    </strong>
                  </div>
                </section>
                {value.note && <p>{value.note}</p>}
              </>
            )
          )}
        </>
      )}
      {!draft && failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {draft && newService && (
        <Dialog
          title={translate('forms.newServiceChargeForInvoice')}
          onClose={() => setNewService(undefined)}
          className="invoice-service-create-dialog"
        >
          <ServiceChargeEditor
            initial={newService}
            allowInvoiceSelection={false}
            session={session}
            customers={emptyParties}
            onCancel={() => setNewService(undefined)}
            onSaved={(charge) => {
              setSelected((old) => [...old.filter((item) => item.id !== charge.id), charge]);
              setNewService(undefined);
            }}
          />
        </Dialog>
      )}
      {loading && <p className="hint">{translate('finance.loading')}</p>}
    </Page>
  );
}
