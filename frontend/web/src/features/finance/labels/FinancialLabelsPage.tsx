import { api, type FinancialLabel } from '../../../shared/api/bff';
import {
  RecordHeading,
  RecordSection,
  RecordActions,
} from '../../../shared/ui/record/RecordLayout';

import { RecordField, RecordGrid } from '../../../shared/ui/record/RecordGrid';
import { exitRecordEdit } from '../../../shared/ui/record/recordExit';
import { RecordPage } from '../../../shared/ui/record/RecordPage';
import { RelatedCreationHint, useRelatedRequests } from '../../../shared/forms/RelatedCreation';
import { draftStorageKey, useDraftRecovery } from '../../../shared/forms/useDraftRecovery';
import { DraftRecovery } from '../../../shared/ui/record/DraftRecovery';
import { saveErrorMessage } from '../../../shared/forms/saveError';

import { registryValueLabel } from '../../registry/registryLabels';
import { useLocalization } from '../../localization/Localization';
import { VatRateSelect } from '../services/VatRateSelect';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { type Session } from '../../../shared/api/session';
import {
  financialLabelDirections,
  financialLabelUnits,
  formatVatRate,
  parseVatRate,
  vatLabel,
} from './financialLabels';
import { Select } from '../../../shared/ui/Select';
import { currenciesWithCurrent } from '../currencies';
import { useFieldValidation } from '../../../shared/forms/fieldValidation';
import { useDiscardConfirmation } from '../../../shared/ui/Dialog';
import {
  initialFinancialLabelQuery,
  restoreFinancialLabelQuery,
} from '../../registry/registryQueryPreferences';
import { type RegistryColumn } from '../../registry/RegistryTable';
import { RegistryView, useRegistry } from '../../registry/useRegistry';

type Draft = Omit<FinancialLabel, 'vat_rate_basis_points'> & { vatRate: string };
function draftOf(value: FinancialLabel): Draft {
  const { vat_rate_basis_points, ...rest } = value;
  return {
    ...rest,
    vatRate: vat_rate_basis_points === null ? '' : formatVatRate(vat_rate_basis_points),
  };
}
export function exitFinancialLabelEdit(
  edit: Omit<Parameters<typeof exitRecordEdit>[0], 'reset'>,
  value: FinancialLabel | undefined,
  setDraft: (draft: Draft) => void,
  after: () => void,
) {
  exitRecordEdit(
    {
      ...edit,
      reset() {
        if (value) setDraft(draftOf(value));
      },
    },
    after,
  );
}
function newLabel(): Draft {
  return {
    id: crypto.randomUUID(),
    name: '',
    direction: 'both',
    unit: 'transportation',
    currency: 'RUB',
    vat_mode: 'exempt',
    vatRate: '',
    note: null,
    archived: false,
    revision: 0,
  };
}
export function FinancialLabelsPage({
  route,
  active,
  session,
  onError,
  onTitle,
  onSaved,
  onCancel,
}: {
  route: string;
  active: boolean;
  session: Session;
  onError: (error: unknown) => void;
  onTitle: (title: string) => void;
  onSaved: (value: FinancialLabel) => void;
  onCancel: () => void;
}) {
  const { translate, locale, catalogVersion } = useLocalization();
  const id = /^\/financial-labels\/([0-9a-f-]{36})/i.exec(route)?.[1];
  const creating = /^\/financial-labels\/new(?:\/|$)/.test(route);
  const creationId = creating ? route.split('/')[3] : undefined;
  const relatedCreation = useRelatedRequests()?.pending.get(route)?.kind === 'financialLabel';
  const editing = creating || route.endsWith('/edit');
  const read = session.permissions.includes('finance.read_financial_labels');
  const write = session.permissions.includes('finance.write_financial_labels');
  const [value, setValue] = useState<FinancialLabel>();
  const [draft, setDraft] = useState<Draft>();
  const initial = useRef('');
  const title = useRef(onTitle);
  title.current = onTitle;
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const validation = useFieldValidation();
  const { confirmDiscard, confirmation } = useDiscardConfirmation();
  const dirty =
    editing &&
    !!draft &&
    JSON.stringify(draft) !==
      (creating ? initial.current : value ? JSON.stringify(draftOf(value)) : '');
  const storageKey = draftStorageKey(session, 'financial-label', id ?? creationId ?? 'new');
  const recovery = useDraftRecovery({
    storageKey,
    revision: value?.revision ?? 0,
    value: draft,
    dirty,
    enabled: editing && write && !!draft && !loading,
    onRestore(raw) {
      const next = raw as Draft;
      if (
        !next ||
        typeof next.id !== 'string' ||
        typeof next.name !== 'string' ||
        typeof next.vatRate !== 'string'
      )
        throw new Error('Invalid draft');
      setDraft(next);
    },
  });
  useEffect(() => {
    const leave = (event: BeforeUnloadEvent) => {
      if (dirty || busy) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty, busy]);
  useEffect(() => {
    title.current(
      creating
        ? translate('entity.newFinancialLabel')
        : (value?.name ??
            (id ? translate('registryField.label_name') : translate('nav.financialLabels'))),
    );
  }, [creating, id, value?.name, locale, catalogVersion]);
  useEffect(() => {
    if (creating) {
      setDraft((old) => {
        if (old) return old;
        const next = { ...newLabel(), ...(creationId ? { id: creationId } : {}) };
        initial.current = JSON.stringify(next);
        return next;
      });
      return;
    }
    if (!id || !read) return;
    const controller = new AbortController();
    setLoading(true);
    setFailure('');
    api('/api/v1/financial-labels/get', session, { id }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setValue(result.label);
          setDraft(draftOf(result.label));
        }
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
  }, [creating, creationId, id, read, session]);
  const registry = useRegistry<FinancialLabel, typeof initialFinancialLabelQuery>({
    registry: 'financial-labels',
    session,
    active: active && !id && !creating,
    readable: read,
    preference: 'financial_labels',
    initialQuery: initialFinancialLabelQuery,
    restoreQuery: restoreFinancialLabelQuery,
    endpoint: '/api/v1/financial-labels/list',
    onError,
  });
  const columns: RegistryColumn<FinancialLabel>[] = [
    {
      id: 'name',
      labelKey: 'registryField.name',
      width: 320,
      required: true,
      sort: 'name',
      render: (item) => (
        <a
          className="link"
          href={`#/financial-labels/${item.id}`}
          onClick={(event) => event.stopPropagation()}
        >
          {item.name}
        </a>
      ),
    },
    {
      id: 'direction',
      labelKey: 'registryField.direction',
      width: 200,
      sort: 'direction',
      render: (item) => registryValueLabel('direction', item.direction, locale),
    },
    {
      id: 'unit',
      labelKey: 'registryField.unit',
      width: 200,
      sort: 'unit',
      render: (item) => registryValueLabel('unit', item.unit, locale),
    },
    {
      id: 'currency',
      labelKey: 'registryField.currency',
      width: 140,
      sort: 'currency',
      render: (item) => item.currency,
    },
    {
      id: 'vat',
      labelKey: 'registryField.vat_minor',
      width: 160,
      filterFields: ['vat_mode', 'vat_rate_basis_points'],
      render: (item) => vatLabel(item, locale),
    },
    {
      id: 'archived',
      labelKey: 'registryField.archived',
      width: 180,
      sort: 'archived',
      render: (item) => (item.archived ? translate('filter.archived') : translate('filter.active')),
    },
  ];
  function cancel() {
    exitFinancialLabelEdit(
      { busy, dirty, confirmDiscard, discard: recovery.discard },
      value,
      setDraft,
      () => {
        setFailure('');
        validation.reset();

        onCancel();
      },
    );
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy || recovery.candidate) return;
    const rate = draft.vat_mode === 'rate' ? parseVatRate(draft.vatRate) : null;
    if (rate === undefined) return;
    setBusy(true);
    setFailure('');
    try {
      const { revision, vatRate, ...body } = draft;
      const result = await api('/api/v1/financial-labels/save', session, {
        ...body,
        vat_rate_basis_points: rate,
        expected_revision: revision,
      });
      setValue(result.label);
      setDraft(draftOf(result.label));
      recovery.markSaved();
      onSaved(result.label);
    } catch (error) {
      setFailure(saveErrorMessage(error, translate('forms.couldNotSaveTheFinancialLabel')));
      onError(error);
    } finally {
      setBusy(false);
    }
  }
  if (!read)
    return (
      <section className="record-page financial-label-page">
        <h1>{translate('nav.financialLabels')}</h1>
        <p>{translate('forms.youDoNotHavePermissionToViewFinancialLabels')}</p>
      </section>
    );
  if (!id && !creating)
    return (
      <RegistryView
        registry={registry}
        columns={columns}
        page
        className="financial-label-page"
        title={translate('nav.financialLabels')}
        actions={
          write && (
            <a className="button primary" href="#/financial-labels/new">
              {translate('registryPage.newLabel')}
            </a>
          )
        }
        emptyTitle={translate('registryPage.noLabels')}
        create={
          write
            ? {
                label: translate('registryPage.newLabel'),
                onClick: () => {
                  location.hash = '/financial-labels/new';
                },
              }
            : undefined
        }
        onOpen={(item) => {
          location.hash = `/financial-labels/${item.id}`;
        }}
      />
    );
  return (
    <RecordPage className="financial-record-workbench financial-label-page record-stable-actions">
      {confirmation}
      {write && !loading && (editing || recovery.saved) && <DraftRecovery recovery={recovery} />}
      <RecordHeading
        guide="label"
        kind={translate('forms.financialLABEL')}
        title={
          creating
            ? translate('entity.newFinancialLabel')
            : (value?.name ?? translate('registryField.label_name'))
        }
        status={value ? translate(value.archived ? 'filter.archived' : 'filter.active') : undefined}
        metadata={
          value ? translate('forms.revisionValue', { revision: value.revision }) : undefined
        }
        mode={editing ? translate(creating ? 'record.creating' : 'record.editing') : undefined}
        actions={
          !editing && value && write ? (
            <a className="button primary" href={`#/financial-labels/${id}/edit`}>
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
      {loading && <p className="hint">{translate('forms.loadingFinancialLabel')}</p>}
      {editing && !write && (
        <p>{translate('forms.youDoNotHavePermissionToEditThisFinancialLabel')}</p>
      )}
      {draft && !loading && (editing ? write : !!value) && (
        <form
          data-recovery-key={editing ? storageKey : undefined}
          className="record-editor-form document-editor"
          onSubmit={editing ? save : undefined}
          data-dirty={dirty}
          data-busy={busy}
          data-validation-attempted={validation.attempted}
          onInvalid={validation.onInvalid}
          onInput={validation.onInput}
        >
          {editing && <RelatedCreationHint route={route} />}
          <fieldset disabled={busy || !!recovery.candidate} className="draft-recovery-fields">
            <RecordSection title={translate('record.calculation')}>
              <RecordGrid editing={editing}>
                <RecordField
                  label={translate('registryField.name')}
                  value={value?.name}
                  span="full"
                >
                  <label>
                    {translate('forms.nameRequired')}
                    <input
                      name="name"
                      required
                      maxLength={256}
                      value={draft.name}
                      disabled={busy}
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    />
                  </label>
                </RecordField>
                <RecordField
                  label={translate('registryField.direction')}
                  value={
                    value &&
                    (registryValueLabel('direction', value.direction, locale) ??
                      financialLabelDirections[value.direction])
                  }
                >
                  <Select
                    label={translate('registryField.direction')}
                    value={draft.direction}
                    disabled={busy}
                    onChange={(direction) =>
                      setDraft({ ...draft, direction: direction as FinancialLabel['direction'] })
                    }
                    options={Object.entries(financialLabelDirections).map(([value, label]) => ({
                      value,
                      label: registryValueLabel('direction', value, locale) ?? label,
                    }))}
                  />
                </RecordField>
                <RecordField
                  label={translate('registryField.unit')}
                  value={
                    value &&
                    (registryValueLabel('unit', value.unit, locale) ??
                      financialLabelUnits[value.unit])
                  }
                >
                  <Select
                    label={translate('registryField.unit')}
                    value={draft.unit}
                    disabled={busy}
                    onChange={(unit) =>
                      setDraft({ ...draft, unit: unit as FinancialLabel['unit'] })
                    }
                    options={Object.entries(financialLabelUnits).map(([value, label]) => ({
                      value,
                      label: registryValueLabel('unit', value, locale) ?? label,
                    }))}
                  />
                </RecordField>
                <RecordField label={translate('forms.defaultCurrency')} value={value?.currency}>
                  <Select
                    label={translate('forms.defaultCurrency')}
                    value={draft.currency}
                    disabled={busy}
                    searchable
                    onChange={(currency) => setDraft({ ...draft, currency })}
                    options={currenciesWithCurrent(draft.currency, locale)}
                  />
                </RecordField>
                <RecordField
                  label={translate('registryField.vat_mode')}
                  value={value && vatLabel(value, locale)}
                >
                  <VatRateSelect
                    value={draft.vatRate}
                    mode={draft.vat_mode}
                    disabled={busy}
                    onMode={(vat_mode) => setDraft((old) => (old ? { ...old, vat_mode } : old))}
                    onChange={(vatRate) => setDraft((old) => (old ? { ...old, vatRate } : old))}
                  />
                </RecordField>
              </RecordGrid>
            </RecordSection>
            <RecordSection title={translate('record.additional')}>
              <RecordGrid editing={editing}>
                <RecordField label={translate('shipment.note')} value={value?.note} span="full">
                  <label>
                    {translate('shipment.note')}
                    <textarea
                      rows={3}
                      maxLength={4000}
                      disabled={busy}
                      value={draft.note ?? ''}
                      onChange={(event) => setDraft({ ...draft, note: event.target.value || null })}
                    />
                  </label>
                </RecordField>
                <RecordField
                  label={translate('registryField.archived')}
                  value={value && translate(value.archived ? 'filter.archived' : 'filter.active')}
                  span="full"
                >
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={draft.archived}
                      disabled={busy || relatedCreation}
                      onChange={(event) => setDraft({ ...draft, archived: event.target.checked })}
                    />
                    {translate('filter.archived')}
                  </label>
                </RecordField>
              </RecordGrid>
            </RecordSection>
          </fieldset>
          {editing && (
            <RecordActions
              error={failure}
              issues={validation.issues}
              onIssueClick={validation.focusIssue}
              status={
                dirty
                  ? translate(
                      recovery.persisted && !recovery.failed ? 'draft.local' : 'shipment.unsaved',
                    )
                  : creating
                    ? translate('record.creating')
                    : ''
              }
            >
              <button type="button" disabled={busy} onClick={cancel}>
                {translate('action.cancel')}
              </button>
              <button className="primary" disabled={busy || !!recovery.candidate}>
                {busy
                  ? translate('shipment.saving')
                  : translate(relatedCreation ? 'related.createAndSelect' : 'action.save')}
              </button>
            </RecordActions>
          )}
        </form>
      )}
    </RecordPage>
  );
}
