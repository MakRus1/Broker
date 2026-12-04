import type { HistoryChange, SalesSettings } from '../../shared/api/bff';
import { CustomerContactPerson } from './CustomerContacts';
import { translate as translateMessage, type MessageKey } from '../../../../shared/i18n/catalog';
import type { Session } from '../../shared/api/session';
import { useLocalization } from '../localization/Localization';
import { ChangeHistory } from '../../shared/ui/record/ChangeHistory';
import type { HistoryValueFormat } from '../../shared/ui/record/HistoryChanges';
import { SalesCustomerName } from './SalesCustomerName';
import { InquiryShipmentLink } from './InquiryShipmentLink';
import type { SalesResource } from './types';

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

/** Подписи полей предложения и его строк (proposal_line) в истории. */
export const proposalHistoryFields: Readonly<Record<string, MessageKey>> = {
  'input.title': 'proposal.name',
  status: 'registryField.status',
  'input.calculation_date': 'proposal.date',
  'input.valid_until': 'proposal.validUntil',
  'input.delivery_days': 'proposal.deliveryDays',
  'input.note': 'sales.note',
  'reporting.sale.net_minor': 'proposal.saleNet',
  'reporting.purchase.net_minor': 'proposal.purchaseNet',
  label_name: 'proposal.service',
  supplier_name: 'proposal.supplier',
  'input.quantity_milli': 'proposal.quantity',
  'input.sale.price_minor': 'proposal.sale',
  'input.purchase.price_minor': 'proposal.purchase',
};

/** Подписи полей запроса ставок и его котировок (rfq_quote) в истории. */
export const rfqHistoryFields: Readonly<Record<string, MessageKey>> = {
  'input.title': 'rfq.name',
  'input.status': 'registryField.status',
  'input.responsible_subject': 'rfq.responsible',
  'input.answer_by': 'rfq.answerBy',
  'input.note': 'sales.note',
  title: 'proposal.name',
  supplier_name: 'proposal.supplier',
  valid_until: 'proposal.validUntil',
  delivery_days: 'proposal.deliveryDays',
  note: 'sales.note',
};

const proposalStatuses = ['draft', 'offered', 'accepted'] as const;
const rfqStatuses = ['in_progress', 'ready', 'cancelled'] as const;

/** Статусы предложения и запроса ставок подписываются своими переводами. */
export const proposalHistoryFormat: HistoryValueFormat = (change, values, locale) =>
  change.field === 'status' && values.length
    ? values
        .map((value) =>
          proposalStatuses.includes(value as (typeof proposalStatuses)[number])
            ? translateMessage(
                locale,
                `proposal.status.${value as (typeof proposalStatuses)[number]}`,
              )
            : value,
        )
        .join(', ')
    : undefined;
export const rfqHistoryFormat: HistoryValueFormat = (change, values, locale) =>
  change.field === 'input.status' && values.length
    ? values
        .map((value) =>
          rfqStatuses.includes(value as (typeof rfqStatuses)[number])
            ? translateMessage(locale, `rfq.status.${value as (typeof rfqStatuses)[number]}`)
            : value,
        )
        .join(', ')
    : undefined;

/** Название элемента списка по изменениям события: новое или прежнее значение поля. */
export function historySubjectName(
  id: string,
  changes: readonly HistoryChange[],
  field: string,
  fallback?: string,
) {
  const change = changes.find((item) => item.subject?.id === id && item.field === field);
  return change?.after?.[0] || change?.before?.[0] || fallback || id;
}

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
      kind={translate(resource === 'cards' ? 'sales.card' : 'sales.inquiry')}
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
