import { useLocalization } from '../../localization/Localization';
import type { Session } from '../../../shared/api/session';
import { ChangeHistory } from '../../../shared/ui/record/ChangeHistory';
import { RecordLink, type RecordLinkSource } from '../../../shared/ui/record/RecordLink';
import { SalesCustomerName } from '../../sales/SalesCustomerName';
import { InquiryShipmentLink } from '../../sales/InquiryShipmentLink';
import {
  financialHistoryFields,
  financialHistoryFormat,
  financialHistoryTitle,
  historyEntityLabel,
  type HistoryKind,
} from './historyTypes';
import './financialHistory.css';

const sources = {
  invoices: {
    url: '/api/v1/invoices/get',
    body: (id) => ({ id }),
    name: (result) => result.invoice?.number,
    href: (result, id) => `#/${result.invoice?.direction}-invoices/${id}`,
  },
  payments: {
    url: '/api/v1/payments/get',
    body: (id) => ({ id }),
    name: (result) => result.payment?.number,
    href: (result, id) =>
      `#/${result.payment?.kind === 'disbursement' ? 'disbursements' : 'receipts'}/${id}`,
  },
  service_charges: {
    url: '/api/v1/service-charges/get',
    body: (id) => ({ id }),
    name: (result) => result.charge?.label_name,
  },
  financial_labels: {
    url: '/api/v1/financial-labels/get',
    body: (id) => ({ id }),
    name: (result) => result.label?.name,
  },
  contracts: {
    url: '/api/v1/contracts/get',
    body: (id) => ({ id }),
    name: (result) => result.contract?.number,
    href: (_, id) => `#/contracts/${id}`,
  },
  transportations: {
    url: '/api/v1/transportations/get',
    body: (id) => ({ transportation_id: id }),
    name: (result) =>
      result.transportation?.container_number ?? result.transportation?.shipment_number,
    href: (_, id) => `#/transportations/${id}`,
  },
} satisfies Record<string, RecordLinkSource>;

export function FinancialHistory({
  kind,
  id,
  revision,
  session,
}: {
  kind: HistoryKind;
  id: string;
  revision: number;
  session: Session;
}) {
  const { translate, locale } = useLocalization();
  const link = (source: RecordLinkSource) => (value: string) => (
    <RecordLink id={value} session={session} source={source} />
  );
  return (
    <ChangeHistory
      url={`/api/v1/${kind}/history`}
      id={id}
      version={revision}
      session={session}
      kind={translate('forms.changeHistory')}
      title={(event) => financialHistoryTitle(event, kind, locale)}
      labels={financialHistoryFields(kind)}
      format={financialHistoryFormat}
      lookups={{
        counterparties: (value) => <SalesCustomerName id={value} session={session} />,
        shipments: (value) => <InquiryShipmentLink id={value} session={session} />,
        invoices: link(sources.invoices),
        financial_labels: link(sources.financial_labels),
        contracts: link(sources.contracts),
        transportations: link(sources.transportations),
      }}
      subjects={{
        service_charge: {
          label: historyEntityLabel('service_charge'),
          name: link(sources.service_charges),
        },
        invoice: { label: historyEntityLabel('invoice'), name: link(sources.invoices) },
        payment: { label: historyEntityLabel('payment'), name: link(sources.payments) },
      }}
    />
  );
}
