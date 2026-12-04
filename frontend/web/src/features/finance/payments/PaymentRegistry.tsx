import type { Payment, PaymentKind } from '../../../shared/api/bff';
import { useLocalization } from '../../localization/Localization';
import { type Session } from '../../../shared/api/session';
import { CalendarDate } from '../../../shared/dates/CalendarDate';
import { type RegistryScope } from '../../registry/registryFilters';
import { initialInvoiceQuery, restoreInvoiceQuery } from '../../registry/registryQueryPreferences';
import { type RegistryColumn } from '../../registry/RegistryTable';
import { RegistryView, useRegistry } from '../../registry/useRegistry';
import { formatFixed } from '../services/serviceCharges';
import { paymentBase } from './payments';
// Строка реестра платежей из BFF: платёж и названия сторон.
type PaymentRegistryRow = Payment & { counterparty_name?: string; own_company_name?: string };
const initialPaymentQuery = { ...initialInvoiceQuery, sort: 'payment_date' };
const restorePaymentQuery = (raw: unknown) => {
  const query = restoreInvoiceQuery(raw);
  return { ...query, sort: query.sort === 'invoice_date' ? 'payment_date' : query.sort };
};
const date = (value: string | null) =>
  value ? CalendarDate.fromISO(value).toDisplayString() : '—';
export function PaymentRegistry({
  kind,
  active,
  session,
  scope,
  refreshVersion = 0,
}: {
  kind: PaymentKind;
  active: boolean;
  session: Session;
  scope?: RegistryScope;
  refreshVersion?: number;
}) {
  const { translate } = useLocalization();
  const registry = useRegistry<PaymentRegistryRow, typeof initialPaymentQuery>({
    registry: 'payments',
    session,
    active,
    refreshVersion,
    preference: `${kind}-payments`,
    initialQuery: initialPaymentQuery,
    restoreQuery: restorePaymentQuery,
    scope,
    endpoint: '/api/v1/payments/list',
    params: { kind },
  });
  const unavailable = translate('lookup.counterpartyUnavailable');
  const base = paymentBase(kind);
  const canCreate = !scope && session.permissions.includes('finance.write_payments');
  const createLabel = translate(
    kind === 'receipt' ? 'registryPage.addReceipt' : 'registryPage.addDisbursement',
  );
  const columns: RegistryColumn<PaymentRegistryRow>[] = [
    {
      id: 'number',
      labelKey: 'registryField.payment',
      width: 220,
      required: true,
      sort: 'number',
      render: (item) => (
        <a className="link" href={`#${base}/${item.id}`} onClick={(e) => e.stopPropagation()}>
          {item.number}
        </a>
      ),
    },
    {
      id: 'counterparty',
      labelKey: 'registryField.counterparty_id',
      width: 260,
      filterFields: ['counterparty_id'],
      render: (item) => item.counterparty_name ?? unavailable,
    },
    {
      id: 'own_company',
      labelKey: 'registryField.own_company',
      width: 260,
      filterFields: ['own_company_id'],
      render: (item) => item.own_company_name ?? unavailable,
    },
    {
      id: 'payment_date',
      labelKey: 'registryField.payment_date',
      width: 180,
      sort: 'payment_date',
      render: (item) => date(item.payment_date),
    },
    {
      id: 'total',
      labelKey: 'registryField.amount',
      width: 200,
      sort: 'amount_minor',
      filterFields: ['amount_minor'],
      render: (item) => `${formatFixed(item.amount_minor, 2)} ${item.currency}`,
    },
    {
      id: 'archived',
      labelKey: 'registryField.archived',
      width: 170,
      sort: 'archived',
      render: (item) => (item.archived ? translate('filter.archived') : translate('filter.active')),
    },
  ];
  return (
    <RegistryView
      registry={registry}
      columns={columns}
      className="invoice-registry registry-workbench"
      title={
        scope ? undefined : translate(kind === 'receipt' ? 'nav.receipts' : 'nav.disbursements')
      }
      actions={
        canCreate && (
          <a className="button primary" href={`#${base}/new`}>
            {createLabel}
          </a>
        )
      }
      emptyTitle={translate('registryPage.noPayments')}
      create={
        canCreate
          ? {
              label: createLabel,
              onClick: () => {
                location.hash = `${base}/new`;
              },
            }
          : undefined
      }
      onOpen={(item) => {
        location.hash = `${base}/${item.id}`;
      }}
    />
  );
}
