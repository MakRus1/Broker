import { useFieldValidation } from '../../shared/forms/fieldValidation';
import {
  api,
  type ContactKind,
  type HistoryEvent,
  type IsoDate,
  type SalesContact,
  type SalesCard,
} from '../../shared/api/bff';
import { RecordFields } from '../../shared/ui/record/RecordLayout';
import { RecordHistoryEntry } from '../../shared/ui/record/RecordHistory';
import { HistoryChanges, type HistoryValueFormat } from '../../shared/ui/record/HistoryChanges';
import { translate as translateMessage } from '../../../../shared/i18n/catalog';
import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '../../shared/api/session';
import { IsoDateInput } from '../../shared/dates/DateInput';
import { localDate } from '../../shared/dates/calendar';
import { Select } from '../../shared/ui/Select';
import { EmployeeName } from '../../shared/profile/EmployeeName';
import { useLocalization } from '../localization/Localization';
import './salesInteractions.css';
import { useDraftRecovery, draftStorageKey } from '../../shared/forms/useDraftRecovery';
import { DraftRecovery } from '../../shared/ui/record/DraftRecovery';
import { useDiscardConfirmation } from '../../shared/ui/Dialog';

type InteractionKind = ContactKind;
type Interaction = SalesContact;
const interactionPageSize = 3;
const kinds: InteractionKind[] = ['call', 'email', 'meeting', 'other'];
/** Подписи полей записи контакта в истории. */
export const interactionHistoryFields = {
  kind: 'sales.interaction.kind',
  contact_date: 'sales.interaction.date',
  result: 'sales.interaction.result',
  next_action: 'sales.interaction.nextAction',
  next_action_date: 'sales.interaction.nextDate',
} as const;
/** Вид контакта показывается подписью; остальные поля — общим форматом. */
export const interactionHistoryFormat: HistoryValueFormat = (change, values, locale) =>
  change.field === 'kind' && values.length
    ? values
        .map((kind) =>
          kinds.includes(kind as InteractionKind)
            ? translateMessage(locale, `sales.interaction.${kind as InteractionKind}`)
            : kind,
        )
        .join(', ')
    : undefined;
export function SalesInteractions({
  card,
  session,
  onSaved,
}: {
  card: SalesCard;
  session: Session;
  onSaved: (card: SalesCard) => void;
}) {
  const { translate } = useLocalization();
  const [items, setItems] = useState<Interaction[]>([]);
  const [visibleCount, setVisibleCount] = useState(interactionPageSize);
  const [before, setBefore] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [failure, setFailure] = useState('');
  const validation = useFieldValidation();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<{
    id: string;
    revision?: number;
    kind: InteractionKind;
    contact_date?: IsoDate;
    result: string;
    next_action: string;
    next_action_date?: IsoDate;
  }>();
  // События от новых к старым; changes — поля, изменённые относительно предыдущей редакции.
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [historyError, setHistoryError] = useState('');
  const original = form?.revision ? items.find((item) => item.id === form.id) : undefined;
  const dirty =
    !!form &&
    (form.revision
      ? form.kind !== original?.kind ||
        form.contact_date !== original.contact_date ||
        form.result !== original.result ||
        form.next_action !== (original.next_action ?? '') ||
        form.next_action_date !== original.next_action_date
      : !!form.result || !!form.next_action || !!form.next_action_date);
  const { confirmDiscard, confirmation } = useDiscardConfirmation();
  const recovery = useDraftRecovery({
    storageKey: draftStorageKey(session, 'sales-contact', card.id),
    revision: card.revision,
    value: form ?? {},
    dirty,
    enabled: session.permissions.includes('sales.write'),
    onRestore(raw) {
      const restored = raw as NonNullable<typeof form>;
      if (
        !restored ||
        !restored.id ||
        !kinds.includes(restored.kind) ||
        typeof restored.result !== 'string'
      )
        throw new Error('Invalid contact draft');
      setForm(restored);
    },
  });
  useEffect(() => {
    const controller = new AbortController();
    setVisibleCount(interactionPageSize);
    api(
      '/api/v1/sales/contacts/list',
      session,
      { card_id: card.id, limit: interactionPageSize },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems(result.items);
          setBefore(result.next_before);
          setLoaded(true);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) setFailure(error.message);
      });
    return () => controller.abort();
  }, [card.id, session]);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form || busy) return;
    const candidate = {
      id: form.id,
      card_id: card.id,
      expected_revision: form.revision ?? card.revision,
      kind: form.kind,
      contact_date: form.contact_date,
      result: form.result.trim(),
      ...(form.next_action.trim() || form.next_action_date
        ? {
            next_action: form.next_action.trim(),
            next_action_date: form.next_action_date,
          }
        : {}),
    };
    // Добавление возвращает и обновлённую карточку, изменение — только запись.
    const element = event.currentTarget;
    const add = form.revision
      ? undefined
      : validation.check(element, '/api/v1/sales/contacts/add', candidate);
    const update = form.revision
      ? validation.check(element, '/api/v1/sales/contacts/update', candidate)
      : undefined;
    if (!add && !update) return;
    setBusy(true);
    setFailure('');
    try {
      const added = add ? await api('/api/v1/sales/contacts/add', session, add) : undefined;
      const item = added
        ? added.item
        : update
          ? (await api('/api/v1/sales/contacts/update', session, update)).item
          : undefined;
      if (!item) return;
      setItems((current) =>
        [item, ...current.filter((other) => other.id !== item.id)].sort(
          (a, b) =>
            b.contact_date.localeCompare(a.contact_date) ||
            b.created_at.localeCompare(a.created_at),
        ),
      );
      recovery.markSaved();
      if (added) onSaved(added.card);
      else {
        const current = await api('/api/v1/sales/cards/get', session, {
          id: card.id,
        });
        onSaved(current.item);
      }
      setForm(undefined);
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function edit(item: Interaction) {
    if (!session.permissions.includes('sales.write') || form || busy) return;
    setForm({
      id: item.id,
      revision: item.revision,
      kind: item.kind,
      contact_date: item.contact_date,
      result: item.result,
      next_action: item.next_action ?? '',
      next_action_date: item.next_action_date,
    });
    setFailure('');
    setHistory([]);
    setHistoryError('');
    try {
      const result = await api('/api/v1/sales/contacts/history', session, { id: item.id });
      setHistory(result.items);
    } catch (error) {
      setHistoryError((error as Error).message);
    }
  }
  async function loadMore() {
    if (busy) return;
    if (visibleCount < items.length) {
      setVisibleCount((count) => count + interactionPageSize);
      return;
    }
    if (!before) return;
    setBusy(true);
    setFailure('');
    try {
      const result = await api('/api/v1/sales/contacts/list', session, {
        card_id: card.id,
        before,
        limit: interactionPageSize,
      });
      setItems((current) => [
        ...current,
        ...result.items.filter((item) => !current.some((saved) => saved.id === item.id)),
      ]);
      setVisibleCount((count) => count + interactionPageSize);
      setBefore(result.next_before);
    } catch (error) {
      setFailure((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="sales-interactions">
      <div className="sales-interactions-heading">
        <h2>{translate('sales.interactions')}</h2>
        {session.permissions.includes('sales.write') && !form && (
          <button
            className="primary"
            onClick={() => {
              setForm({
                id: crypto.randomUUID(),
                kind: 'call',
                contact_date: localDate(),
                result: '',
                next_action: '',
              });
              setFailure('');
            }}
          >
            {translate('sales.interaction.add')}
          </button>
        )}
      </div>
      {confirmation}
      <DraftRecovery recovery={recovery} />
      {form && (
        <form
          className="sales-interaction-editor"
          onSubmit={save}
          onInvalid={validation.onInvalid}
          onInput={validation.onInput}
        >
          <h3>{translate(form.revision ? 'sales.interaction.edit' : 'sales.interaction.add')}</h3>
          <RecordFields>
            <div>
              <Select
                label={translate('sales.interaction.kind')}
                value={form.kind}
                onChange={(kind) => setForm({ ...form, kind: kind as InteractionKind })}
                options={kinds.map((kind) => ({
                  value: kind,
                  label: translate(`sales.interaction.${kind}`),
                }))}
              />
            </div>
            <label>
              {translate('sales.interaction.date')}
              <IsoDateInput
                required
                name="contact_date"
                value={form.contact_date}
                onChange={(contact_date) => setForm({ ...form, contact_date })}
              />
            </label>
            <label className="record-field-wide">
              {translate('sales.interaction.result')}
              <textarea
                required
                name="result"
                maxLength={10000}
                rows={3}
                value={form.result}
                onChange={(event) => setForm({ ...form, result: event.target.value })}
              />
            </label>
            <label>
              {translate('sales.interaction.nextAction')}
              <input
                name="next_action"
                maxLength={1000}
                value={form.next_action}
                onChange={(event) => setForm({ ...form, next_action: event.target.value })}
              />
            </label>
            <label>
              {translate('sales.interaction.nextDate')}
              <IsoDateInput
                name="next_action_date"
                value={form.next_action_date}
                onChange={(next_action_date) => setForm({ ...form, next_action_date })}
              />
            </label>
          </RecordFields>
          <p className="muted">
            {translate(form.revision ? 'sales.interaction.editHint' : 'sales.interaction.nextHint')}
          </p>
          {validation.issues.map((issue, index) => (
            <p key={index} className="error" role="alert">
              {issue.label}: {issue.message}
            </p>
          ))}
          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          <div className="sales-interaction-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                confirmDiscard(dirty, () => {
                  recovery.discard();
                  setForm(undefined);
                  setFailure('');
                });
              }}
            >
              {translate('action.cancel')}
            </button>
            <button className="primary" disabled={busy}>
              {translate(form.revision ? 'action.save' : 'sales.interaction.save')}
            </button>
          </div>
        </form>
      )}
      {form?.revision && (
        <details className="record-history sales-interaction-history">
          <summary>{translate('forms.changeHistory')}</summary>
          {historyError && (
            <p className="error" role="alert">
              {historyError}
            </p>
          )}
          {history.map((entry, index) => (
            <RecordHistoryEntry
              key={entry.id}
              initiallyOpen={index === 0}
              title={translate(entry.revision === 1 ? 'history.created' : 'history.updated')}
              actor={
                <EmployeeName
                  format="login"
                  subject={entry.actor.split('#').at(-1)}
                  session={session}
                />
              }
              occurredAt={entry.occurred_at}
              revision={translate('sales.revision', { revision: entry.revision ?? '—' })}
            >
              <HistoryChanges
                changes={entry.changes}
                labels={interactionHistoryFields}
                session={session}
                format={interactionHistoryFormat}
              />
            </RecordHistoryEntry>
          ))}
        </details>
      )}
      {!form && failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {!loaded && !failure && <p>{translate('common.loading')}</p>}
      {loaded && items.length === 0 && (
        <p className="muted">{translate('sales.interaction.empty')}</p>
      )}
      <div className="sales-interaction-list" hidden={Boolean(form)}>
        {items.slice(0, visibleCount).map((item) => (
          <article className="sales-interaction" key={item.id}>
            <div className="sales-interaction-meta">
              <span className="sales-interaction-kind">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {item.kind === 'call' ? (
                    <path d="M5 3h4l2 5-3 2a15 15 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2C10 21 3 14 3 5a2 2 0 0 1 2-2z" />
                  ) : item.kind === 'email' ? (
                    <>
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 6 9 7 9-7" />
                    </>
                  ) : (
                    <>
                      <rect x="4" y="5" width="16" height="16" rx="2" />
                      <path d="M8 3v4m8-4v4M4 11h16" />
                    </>
                  )}
                </svg>
                <strong>{translate(`sales.interaction.${item.kind}`)}</strong>
              </span>
              <time dateTime={item.contact_date}>
                {item.contact_date.split('-').reverse().join('.')}
              </time>
              <EmployeeName subject={item.author_subject} session={session} />
              {session.permissions.includes('sales.write') && (
                <button
                  type="button"
                  className="sales-interaction-edit"
                  onClick={() => void edit(item)}
                >
                  {translate('sales.edit')}
                </button>
              )}
            </div>
            <p className="sales-interaction-result">{item.result}</p>
            {item.next_action && (
              <div className="sales-interaction-next">
                <div>
                  <small>{translate('sales.interaction.nextAction')}</small>
                  <span>{item.next_action}</span>
                </div>
                {item.next_action_date && (
                  <time dateTime={item.next_action_date}>
                    {item.next_action_date.split('-').reverse().join('.')}
                  </time>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
      {!form && (before || visibleCount > interactionPageSize || visibleCount < items.length) && (
        <div className="sales-interaction-actions">
          {(before || visibleCount < items.length) && (
            <button type="button" disabled={busy} onClick={() => void loadMore()}>
              {translate('sales.interaction.more')}
            </button>
          )}
          {visibleCount > interactionPageSize && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setVisibleCount(interactionPageSize)}
            >
              {translate('registry.collapseText')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
