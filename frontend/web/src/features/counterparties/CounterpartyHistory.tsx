import { useLocalization } from '../localization/Localization';
import { EmployeeName } from '../../shared/profile/EmployeeName';
import { AutoLoadMore } from '../../shared/ui/AutoLoadMore';
import { useEffect, useRef, useState } from 'react';
import { request } from '../../shared/api/http';
import { type Session } from '../../shared/api/session';
import { formatDate } from '../transportations/transportation';
import { HistoryChanges, historyBeforeUnknown } from '../../shared/ui/record/HistoryChanges';
import {
  counterpartyActions,
  counterpartyHistoryFields,
  counterpartyHistoryFormat,
  type CounterpartyEvent,
} from './counterpartyChanges';

export function CounterpartyHistory({
  id,
  session,
  onError,
  version,
}: {
  id: string;
  session: Session;
  onError: (error: unknown) => void;
  version: number;
}) {
  const { translate, locale } = useLocalization();
  const [items, setItems] = useState<CounterpartyEvent[]>([]);
  const [selected, setSelected] = useState<CounterpartyEvent>();
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [failure, setFailure] = useState('');
  const pending = useRef<AbortController | undefined>(undefined);
  useEffect(() => {
    const controller = new AbortController();
    pending.current?.abort();
    pending.current = controller;
    setItems([]);
    setMore(false);
    setSelected(undefined);
    setFailure('');
    setBusy(true);
    void request<{ items: CounterpartyEvent[] }>(
      '/api/v1/counterparties/history',
      session,
      { id, limit: 50 },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems(result.items);
          setMore(result.items.length === 50);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setFailure(
            error instanceof Error ? error.message : translate('forms.couldNotLoadHistory'),
          );
          onError(error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [id, session, version, onError]);
  async function next() {
    if (busy || !items.length) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setFailure('');
    try {
      const result = await request<{ items: CounterpartyEvent[] }>(
        '/api/v1/counterparties/history',
        session,
        { id, before: items.at(-1)!.id, limit: 50 },
        controller.signal,
      );
      if (!controller.signal.aborted) {
        setItems((old) => [...old, ...result.items]);
        setMore(result.items.length === 50);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setFailure(error instanceof Error ? error.message : translate('forms.couldNotLoadHistory'));
        onError(error);
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  if (selected) {
    const created = selected.action === 'create_counterparty';
    return (
      <section className="counterparty-history">
        <div className="section-heading">
          <h2>{counterpartyActions(locale)[selected.action] || selected.action}</h2>
          <button onClick={() => setSelected(undefined)}>
            {translate('counterparty.backToHistory')}
          </button>
        </div>
        <p className="history-metadata">
          <EmployeeName
            format="login"
            subject={selected.actor.split('#').at(-1)}
            session={session}
          />{' '}
          · {formatDate(selected.occurred_at, locale)}
          {selected.revision !== undefined &&
            ` · ${translate('forms.revisionValue', { revision: selected.revision })}`}
        </p>
        {!created && historyBeforeUnknown(selected.changes) && (
          <p className="route-notice">{translate('counterparty.historyMissing')}</p>
        )}
        <HistoryChanges
          changes={selected.changes}
          labels={counterpartyHistoryFields}
          format={counterpartyHistoryFormat}
          session={session}
        />
      </section>
    );
  }
  return (
    <section className="counterparty-history" aria-busy={busy}>
      <h2>{translate('forms.changeHistory')}</h2>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {!busy && !failure && !items.length && (
        <p className="hint">{translate('forms.noChangesYet')}</p>
      )}
      {items.map((event) => (
        <article className="history-entry" key={event.id}>
          <button className="history-row" onClick={() => setSelected(event)}>
            <strong>{counterpartyActions(locale)[event.action] || event.action}</strong>
            <span title={event.actor}>
              <EmployeeName
                format="login"
                subject={event.actor.split('#').at(-1)}
                session={session}
              />{' '}
              · {formatDate(event.occurred_at, locale)}
            </span>
            <span>
              {event.revision === undefined
                ? translate('counterparty.revisionNotRecorded')
                : translate('forms.revisionValue', { revision: event.revision })}
            </span>
          </button>
        </article>
      ))}
      <AutoLoadMore enabled={more} loading={busy} failed={Boolean(failure)} onLoad={next} />
    </section>
  );
}
