import type { HistoryChange } from '../../api/bff';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MessageKey } from '../../../../../shared/i18n/catalog';
import { useLocalization } from '../../../features/localization/Localization';
import { request } from '../../api/http';
import type { Session } from '../../api/session';
import { createHistoryLoader } from '../../profile/employeeDirectory';
import { EmployeeName } from '../../profile/EmployeeName';
import { AutoLoadMore } from '../AutoLoadMore';
import {
  HistoryChanges,
  historyBeforeUnknown,
  type HistorySubjects,
  type HistoryValueFormat,
} from './HistoryChanges';
import { RecordHistoryEntry } from './RecordHistory';

/** Событие истории в общем формате: изменённые поля относительно предыдущей редакции. */
export interface ChangeEvent {
  id: number;
  /** Сущность записи, когда в историю попадают и связанные (позиции поставки). */
  entity?: string;
  action: string;
  revision: number;
  actor?: string | null;
  occurred_at: string;
  changes: HistoryChange[];
}

const pageSize = 50;

/** История сущности из ручки `<url>` ({id, before, limit}), новые события сверху. */
export function ChangeHistory({
  url,
  id,
  idField = 'id',
  session,
  kind,
  title,
  labels,
  format,
  lookups,
  subjects,
  version,
}: {
  url: string;
  id: string;
  /** Имя поля идентификатора в запросе. */
  idField?: string;
  session: Session;
  /** Что изменилось, в заголовке события: «Договор · изменение». */
  kind: string;
  /** Свой заголовок события вместо «<kind> · создание/изменение». */
  title?: (event: ChangeEvent) => string;
  labels: Readonly<Record<string, MessageKey>>;
  format?: HistoryValueFormat;
  lookups?: Readonly<Record<string, (value: string) => ReactNode>>;
  subjects?: HistorySubjects;
  /** Смена значения перечитывает историю, например после сохранения. */
  version?: unknown;
}) {
  const { translate } = useLocalization();
  const loadAuthor = useMemo(() => createHistoryLoader(session), [session, url, id, version]);
  const [items, setItems] = useState<ChangeEvent[]>([]);
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setItems([]);
    setCursor(undefined);
  }, [url, id, session, version]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    request<{ items: ChangeEvent[] }>(
      url,
      session,
      { [idField]: id, before: cursor, limit: pageSize },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems((old) => (cursor === undefined ? result.items : [...old, ...result.items]));
          setMore(result.items.length === pageSize);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [url, id, idField, session, cursor, attempt, version]);
  return (
    <section className="record-history" aria-label={translate('forms.changeHistory')}>
      <div className="section-heading">
        <h2>{translate('forms.changeHistory')}</h2>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}{' '}
          <button type="button" onClick={() => setAttempt((value) => value + 1)}>
            {translate('filter.retry')}
          </button>
        </p>
      )}
      {!loading && !error && !items.length && (
        <p className="empty-state">{translate('history.empty')}</p>
      )}
      {items.map((item, index) => (
        <RecordHistoryEntry
          key={item.id}
          title={
            title?.(item) ??
            `${kind} · ${translate(item.revision === 1 ? 'history.created' : 'history.updated')}`
          }
          actor={
            <EmployeeName
              format="login"
              subject={item.actor?.split('#').at(-1)?.trim()}
              session={session}
              loadAuthor={loadAuthor}
            />
          }
          occurredAt={item.occurred_at}
          revision={translate('forms.revisionValue', { revision: item.revision })}
          initiallyOpen={index === 0}
        >
          {item.revision > 1 && historyBeforeUnknown(item.changes) && (
            <p className="route-notice">{translate('history.previousMissing')}</p>
          )}
          <HistoryChanges
            changes={item.changes}
            labels={labels}
            session={session}
            format={format}
            lookups={lookups}
            subjects={subjects}
          />
        </RecordHistoryEntry>
      ))}
      <AutoLoadMore
        enabled={more && !error}
        loading={loading}
        onLoad={async () => setCursor(items.at(-1)?.id)}
      />
    </section>
  );
}
