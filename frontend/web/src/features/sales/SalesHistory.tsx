import { CustomerContactPerson } from './CustomerContacts';
import type { MessageKey } from '../../../../shared/i18n/catalog';
import type { Session } from '../../shared/api/session';
import { useLocalization } from '../localization/Localization';
import { ChangeHistory } from '../../shared/ui/record/ChangeHistory';
import { SalesCustomerName } from './SalesCustomerName';
import { InquiryShipmentLink } from './InquiryShipmentLink';
import type { SalesResource, SalesSettings } from './types';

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
  return (
    <ChangeHistory
      url={`/api/v1/sales/${resource}/history`}
      id={id}
      session={session}
      title={(item) =>
        `${translate(resource === 'cards' ? 'sales.card' : 'sales.inquiry')} · ${translate(item.revision === 1 ? 'history.created' : 'history.updated')}`
      }
      labels={salesHistoryFields[resource]}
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
  );
}
