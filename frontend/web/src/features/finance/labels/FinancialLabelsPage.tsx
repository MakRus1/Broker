import { api, type FinancialLabel } from '../../../shared/api/bff';
import { RecordField } from '../../../shared/ui/record/RecordGrid';
import { RecordForm, RecordFormSection, useRecordForm } from '../../../shared/ui/record/RecordForm';
import { RelatedCreationHint, useRelatedRequests } from '../../../shared/forms/RelatedCreation';
import { draftStorageKey, useDraftRecovery } from '../../../shared/forms/useDraftRecovery';
import { DraftRecovery } from '../../../shared/ui/record/DraftRecovery';
import { saveErrorMessage } from '../../../shared/forms/saveError';

import { registryValueLabel } from '../../registry/registryLabels';
import { useLocalization } from '../../localization/Localization';
import { VatRateSelect } from '../services/VatRateSelect';
import { useEffect, useRef, useState } from 'react';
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
  const editing = creating || route.endsWith('/edit');
  const read = session.permissions.includes('finance.read_financial_labels');
  const write = session.permissions.includes('finance.write_financial_labels');
  const [value, setValue] = useState<FinancialLabel>();
  const title = useRef(onTitle);
  title.current = onTitle;
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    title.current(
      creating
        ? translate('entity.newFinancialLabel')
        : (value?.name ??
            (id ? translate('registryField.label_name') : translate('nav.financialLabels'))),
    );
  }, [creating, id, value?.name, locale, catalogVersion]);
  useEffect(() => {
    if (!id || !read) return;
    const controller = new AbortController();
    setLoading(true);
    setFailure('');
    api('/api/v1/financial-labels/get', session, { id }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setValue(result.label);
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
  }, [id, read, session]);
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
  if (editing && !write)
    return <p>{translate('forms.youDoNotHavePermissionToEditThisFinancialLabel')}</p>;
  if (failure) return <p role="alert">{failure}</p>;
  if (loading || (!creating && !value)) return <p>{translate('forms.loadingFinancialLabel')}</p>;
  return (
    <FinancialLabelForm
      key={id ?? route}
      route={route}
      value={creating ? undefined : value}
      session={session}
      onCancel={onCancel}
      onError={onError}
      onSaved={(label) => {
        setValue(label);
        onSaved(label);
      }}
    />
  );
}

export function FinancialLabelForm({
  route,
  value,
  session,
  onError,
  onSaved,
  onCancel,
}: {
  route: string;
  value?: FinancialLabel;
  session: Session;
  onError: (error: unknown) => void;
  onSaved: (label: FinancialLabel) => void;
  onCancel: () => void;
}) {
  const { translate, locale } = useLocalization();
  const relatedCreation = useRelatedRequests()?.pending.get(route)?.kind === 'financialLabel';
  const creationId = value ? undefined : route.split('/')[3];
  const mode = !value ? 'create' : route.endsWith('/edit') ? 'edit' : 'view';
  const canWrite = session.permissions.includes('finance.write_financial_labels');
  const [initial] = useState(() =>
    value ? draftOf(value) : { ...newLabel(), ...(creationId ? { id: creationId } : {}) },
  );
  const [draft, setDraft] = useState(initial);
  const original = value ? draftOf(value) : initial;
  const dirty = JSON.stringify(draft) !== JSON.stringify(original);
  const storageKey = draftStorageKey(session, 'financial-label', value?.id ?? creationId ?? 'new');
  const recovery = useDraftRecovery({
    storageKey,
    revision: original.revision,
    value: draft,
    dirty,
    enabled: mode !== 'view' && canWrite,
    onRestore(raw) {
      const next = raw as Draft;
      if (
        !next ||
        typeof next.id !== 'string' ||
        ((value || creationId) && next.id !== original.id) ||
        next.revision !== original.revision ||
        typeof next.name !== 'string' ||
        typeof next.vatRate !== 'string'
      )
        throw new Error('Invalid draft');
      // Повреждённый код нельзя передать в Intl.DisplayNames. Оставляем выбор
      // пустым до исправления, остальные данные черновика сохраняем.
      if (typeof next.currency !== 'string') {
        setDraft({ ...next, currency: '' });
        return;
      }
      try {
        currenciesWithCurrent(next.currency, locale);
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        setDraft({ ...next, currency: '' });
        return;
      }
      setDraft(next);
    },
  });
  const editor = useRecordForm({
    mode,
    canWrite,
    dirty,
    recovery,
    reset: () => setDraft(original),
    onCancel,
    async onSave(scope, validation) {
      const rate = draft.vat_mode === 'rate' ? parseVatRate(draft.vatRate) : null;
      if (rate === undefined) return false;
      const { revision, vatRate, ...fields } = draft;
      const path = '/api/v1/financial-labels/save';
      const body = validation.check(scope, path, {
        ...fields,
        vat_rate_basis_points: rate,
        expected_revision: revision,
      });
      if (!body) return false;
      const result = await api(path, session, body);
      setDraft(draftOf(result.label));
      onSaved(result.label);
      return true;
    },
    errorMessage(error) {
      onError(error);
      return saveErrorMessage(error, translate('forms.couldNotSaveTheFinancialLabel'));
    },
  });
  return (
    <RecordForm
      editor={editor}
      className="financial-record-workbench financial-label-page"
      translate={translate}
      storageKey={storageKey}
      saveLabel={relatedCreation ? translate('related.createAndSelect') : undefined}
      heading={{
        guide: 'label',
        kind: translate('forms.financialLABEL'),
        title: value?.name ?? translate('entity.newFinancialLabel'),
        status: value ? translate(value.archived ? 'filter.archived' : 'filter.active') : undefined,
        metadata: value
          ? translate('forms.revisionValue', { revision: value.revision })
          : undefined,
        actions: value && (
          <a className="button primary" href={`#/financial-labels/${value.id}/edit`}>
            {translate('shipment.edit')}
          </a>
        ),
      }}
    >
      {editor.editing && <RelatedCreationHint route={route} />}
      {!editor.editing && recovery.saved && <DraftRecovery recovery={recovery} />}
      <RecordFormSection editor={editor} title={translate('record.calculation')}>
        <RecordField label={translate('registryField.name')} value={value?.name} span="full">
          <label>
            {translate('forms.nameRequired')}
            <input
              name="name"
              required
              maxLength={256}
              value={draft.name}
              disabled={editor.blocked}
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
            disabled={editor.blocked}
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
            (registryValueLabel('unit', value.unit, locale) ?? financialLabelUnits[value.unit])
          }
        >
          <Select
            label={translate('registryField.unit')}
            value={draft.unit}
            disabled={editor.blocked}
            onChange={(unit) => setDraft({ ...draft, unit: unit as FinancialLabel['unit'] })}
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
            validation={editor.validation.select('currency')}
            disabled={editor.blocked}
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
            disabled={editor.blocked}
            onMode={(vat_mode) => setDraft((old) => (old ? { ...old, vat_mode } : old))}
            onChange={(vatRate) => setDraft((old) => (old ? { ...old, vatRate } : old))}
          />
        </RecordField>
      </RecordFormSection>
      <RecordFormSection editor={editor} title={translate('record.additional')}>
        <RecordField label={translate('shipment.note')} value={value?.note} span="full">
          <label>
            {translate('shipment.note')}
            <textarea
              name="note"
              rows={3}
              maxLength={4000}
              disabled={editor.blocked}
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
              disabled={editor.blocked || relatedCreation}
              onChange={(event) => setDraft({ ...draft, archived: event.target.checked })}
            />
            {translate('filter.archived')}
          </label>
        </RecordField>
      </RecordFormSection>
    </RecordForm>
  );
}
