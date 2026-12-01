import { CustomerContactPerson } from './CustomerContacts';
import { AutoLoadMore } from '../../shared/ui/AutoLoadMore';
import { useEffect, useState } from 'react';
import type { MessageKey } from '../../../../shared/i18n/catalog';
import { request } from '../../shared/api/http';
import type { Session } from '../../shared/api/session';
import { EmployeeName } from '../../shared/profile/EmployeeName';
import { useLocalization } from '../localization/Localization';
import { RecordHistoryEntry } from '../../shared/ui/record/RecordHistory';
import {
  HistoryChanges,
  historyBeforeUnknown,
  type HistoryChange,
} from '../../shared/ui/record/HistoryChanges';
import { SalesCustomerName } from './SalesCustomerName';
import { InquiryShipmentLink } from './InquiryShipmentLink';
import type { SalesResource, SalesSettings } from './types';
const historyPageSize = 50;

/** Подписи полей карточки и запроса в истории. */
export const salesHistoryFields: Record<SalesResource, Readonly<Record<string, MessageKey>>> = {
  cards: {
    customer_id: 'sales.customer',
    manager_subject: 'sales.manager',
    stage_id: 'sales.stage',
    source: 'sales.source',
    next_action: 'sales.nextAction',
    next_action_date: 'sales.nextActionDate',
    note: 'sales.note',
  },
  inquiries: {
    number: 'registryField.number',
    status: 'sales.status',
    customer_id: 'sales.customer',
    manager_subject: 'sales.manager',
    contact_id: 'sales.contactPerson',
    cargo_description: 'sales.cargo',
    ready_date: 'sales.readyDate',
    desired_delivery_date: 'sales.deliveryDate',
    incoterms: 'sales.incoterms',
    carriage_terms: 'sales.carriage_terms',
    loading: 'sales.loading',
    delivery_city: 'sales.delivery_city',
    delivery_country: 'sales.delivery_country',
    delivery_address: 'sales.delivery_address',
    shipment_id: 'field.shipment',
    note: 'sales.note',
  },
};

export function SalesHistory({
  resource,
  id,
  session,
  settings,
  customerId,
}: {
  resource: SalesResource;
  id: string;
  session: Session;
  settings?: SalesSettings;
  /** Клиент запроса: по нему показываются контактные лица. */
  customerId?: string;
}) {
  const { translate } = useLocalization();
  // События от новых к старым; changes — поля, изменённые относительно предыдущей редакции.
  const [items, setItems] = useState<
    {
      id: number;
      revision: number;
      actor: string;
      occurred_at: string;
      changes: HistoryChange[];
    }[]
  >([]);
  const [error, setError] = useState('');
  const [cursor, setCursor] = useState<number>();
  const [attempt, setAttempt] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    request<{ items: typeof items }>(
      `/api/v1/sales/${resource}/history`,
      session,
      { id, before: cursor, limit: historyPageSize },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setItems((old) => (cursor === undefined ? result.items : [...old, ...result.items]));
          setMore(result.items.length === historyPageSize);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [resource, id, session, cursor, attempt]);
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
      {items.map((item, index) => {
        const actor = item.actor.split('#').at(-1);
        return (
          <RecordHistoryEntry
            key={item.id}
            title={`${translate(resource === 'cards' ? 'sales.card' : 'sales.inquiry')} · ${translate(item.revision === 1 ? 'history.created' : 'history.updated')}`}
            actor={<EmployeeName format="login" subject={actor} session={session} />}
            occurredAt={item.occurred_at}
            revision={translate('sales.revision', { revision: item.revision })}
            initiallyOpen={index === 0}
          >
            {item.revision > 1 && historyBeforeUnknown(item.changes) && (
              <p className="route-notice">{translate('history.previousMissing')}</p>
            )}
            <HistoryChanges
              changes={item.changes}
              labels={salesHistoryFields[resource]}
              session={session}
              lookups={{
                counterparties: (value) => <SalesCustomerName id={value} session={session} />,
                sales_stages: (value) =>
                  settings?.stages.find((stage) => stage.id === value)?.name ?? value,
                customer_contacts: (value) =>
                  customerId ? (
                    <CustomerContactPerson
                      customerId={customerId}
                      session={session}
                      active={true}
                      contactId={value}
                    />
                  ) : (
                    value
                  ),
                shipments: (value) => <InquiryShipmentLink id={value} session={session} />,
              }}
            />
          </RecordHistoryEntry>
        );
      })}
      <AutoLoadMore
        enabled={more && !error}
        loading={loading}
        onLoad={async () => setCursor(items.at(-1)?.id)}
      />
    </section>
  );
}
