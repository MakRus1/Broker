import { useNotifications } from '../../notifications/Notifications';
import { registryValueLabel } from '../../registry/registryLabels';
import { useLocalization } from '../../localization/Localization';
import { InvoicePdfArchiveDialog } from './print/InvoicePdfArchiveDialog';
import { usePagedRowSelection } from '../../registry/usePagedRowSelection';
import { RegistrySelectionActions } from '../../registry/RegistrySelectionActions';
import { InvoicePaymentPicker } from './InvoicePaymentPicker';
import { invoicePaymentProblem, type PaymentTarget } from './invoicePayments';
import '../services/bulkServices.css';
import { useEffect, useState } from 'react';
import { type Session } from '../../../shared/api/session';
import { useReferenceNames } from '../../../shared/references/referenceNames';
import { CalendarDate } from '../../../shared/dates/CalendarDate';
import { type RegistryScope } from '../../registry/registryFilters';
import { type RegistryCursor } from '../../registry/registryCursor';
import { initialInvoiceQuery, restoreInvoiceQuery } from '../../registry/registryQueryPreferences';
import { type RegistryColumn } from '../../registry/RegistryTable';
import { RegistryView, useRegistry } from '../../registry/useRegistry';
import { formatFixed } from '../services/serviceCharges';
import {
  invoiceRegistry,
  type Invoice,
  type InvoiceDirection,
  type InvoiceRegistryItem,
} from './invoices';
type InvoiceRow = Invoice & Omit<InvoiceRegistryItem, 'invoice'>;
const flatten = ({ invoice, ...settlement }: InvoiceRegistryItem): InvoiceRow => ({
  ...invoice,
  ...settlement,
});
const date = (value: string | null) =>
  value ? CalendarDate.fromISO(value).toDisplayString() : '—';
export function InvoiceRegistry({
  direction,
  active,
  session,
  scope,
  refreshVersion = 0,
}: {
  direction: InvoiceDirection;
  active: boolean;
  session: Session;
  scope?: RegistryScope;
  refreshVersion?: number;
}) {
  const { translate, locale } = useLocalization();
  const registry = useRegistry<
    InvoiceRow,
    typeof initialInvoiceQuery,
    { items: InvoiceRegistryItem[]; next_cursor?: RegistryCursor }
  >({
    registry: 'invoices',
    session,
    active,
    refreshVersion,
    preference: `${direction}-invoices`,
    initialQuery: initialInvoiceQuery,
    restoreQuery: restoreInvoiceQuery,
    scope,
    endpoint: '/api/v1/invoices/list',
    params: { direction },
    select: (response) => response.items.map(flatten),
  });
  const { page, query } = registry;
  const counterpartyName = useReferenceNames(
    session,
    'counterparties',
    registry.items.flatMap((item) => [item.counterparty_id, item.own_company_id]),
  );
  const selection = usePagedRowSelection(page, 100, active);
  const chosen = selection.items;
  const targets = chosen.map((item) => ({
    invoice: item,
    outstanding_minor: item.outstanding_minor,
  }));
  const [paying, setPaying] = useState<PaymentTarget[]>();
  const [menu, setMenu] = useState<{ x: number; y: number }>();
  const notifications = useNotifications();
  const setNotice = (message: string) =>
    notifications.publish({ level: 'success', message, route: base });
  const canPay = session.permissions.includes('finance.write_payments');
  const canDownload =
    direction === 'outgoing' && session.permissions.includes('finance.read_invoices');
  const canSelect = canPay || canDownload;
  const canCreate = !scope && session.permissions.includes('finance.write_invoices');
  const [pdfInvoices, setPdfInvoices] = useState<Invoice[]>();
  const archiveProblem = selection.selected.size > 100 ? translate('ui.maxInvoices') : undefined;
  const selectionProblem = selection.resolving ? translate('ui.loadingRecords') : selection.error;
  const problem =
    selection.selected.size > 100
      ? translate('bulk.invoiceLimit')
      : selectionProblem || invoicePaymentProblem(targets, locale);
  function distribute() {
    if (problem) return;
    setMenu(undefined);
    setPaying(targets);
  }
  const base = invoiceRegistry(direction);
  useEffect(() => {
    selection.clear();
    setMenu(undefined);
  }, [query, session, direction, registry.version, refreshVersion]);
  const columns: RegistryColumn<InvoiceRow>[] = [
    {
      id: 'number',
      labelKey: 'entity.invoice',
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
      render: (item) => counterpartyName(item.counterparty_id),
    },
    {
      id: 'own_company',
      labelKey: 'registryField.own_company',
      width: 260,
      filterFields: ['own_company_id'],
      render: (item) => counterpartyName(item.own_company_id),
    },
    {
      id: 'invoice_date',
      labelKey: 'registryField.invoice_date',
      width: 180,
      sort: 'invoice_date',
      render: (item) => date(item.invoice_date),
    },
    {
      id: 'due_date',
      labelKey: 'registryField.due_date',
      width: 180,
      sort: 'due_date',
      render: (item) => date(item.due_date),
    },
    {
      id: 'total',
      labelKey: 'registryField.totalWithVat',
      width: 200,
      filterFields: ['total_minor'],
      sort: 'total_minor',
      render: (item) => `${formatFixed(item.total_minor, 2)} ${item.currency}`,
    },
    {
      id: 'paid_minor',
      labelKey: 'registryField.paid_minor',
      width: 180,
      sort: 'paid_minor',
      filterFields: ['paid_minor'],
      render: (item) => `${formatFixed(item.paid_minor, 2)} ${item.currency}`,
    },
    {
      id: 'outstanding_minor',
      labelKey: 'registryField.outstanding_minor',
      width: 190,
      sort: 'outstanding_minor',
      filterFields: ['outstanding_minor'],
      render: (item) => `${formatFixed(item.outstanding_minor, 2)} ${item.currency}`,
    },
    {
      id: 'payment_status',
      labelKey: 'registryField.payment_status',
      width: 210,
      sort: 'payment_status',
      render: (item) => registryValueLabel('payment_status', item.payment_status, locale),
    },
    {
      id: 'overdue',
      labelKey: 'registryField.overdue',
      width: 160,
      sort: 'overdue_days',
      filterFields: ['overdue'],
      render: (item) =>
        item.overdue_days > 0 ? (
          <span className="invoice-overdue">
            {translate('ui.days', { count: item.overdue_days })}
          </span>
        ) : (
          '—'
        ),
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
        scope
          ? undefined
          : translate(direction === 'incoming' ? 'nav.incomingInvoices' : 'nav.outgoingInvoices')
      }
      actions={
        canCreate && (
          <a className="button primary" href={`#${base}/new`}>
            {translate('registryPage.addInvoice')}
          </a>
        )
      }
      emptyTitle={translate('registryPage.noInvoices')}
      create={
        canCreate
          ? {
              label: translate('registryPage.addInvoice'),
              onClick: () => {
                location.hash = `${base}/new`;
              },
            }
          : undefined
      }
      onOpen={(item) => {
        location.hash = `${base}/${item.id}`;
      }}
      selectionColumn={
        canSelect
          ? {
              header: (
                <input
                  type="checkbox"
                  aria-label={translate('ui.selectInvoices')}
                  checked={selection.allSelected}
                  ref={(node) => {
                    if (node)
                      node.indeterminate =
                        selection.selected.size > 0 && selection.selected.size < page.count;
                  }}
                  onChange={(event) =>
                    selection.setSelected(event.target.checked ? new Set(page.ids) : new Set())
                  }
                />
              ),
              render: (item) => (
                <input
                  type="checkbox"
                  aria-label={translate('ui.selectInvoice', { number: item.number })}
                  checked={selection.selected.has(item.id)}
                  onPointerDown={(event) => selection.start(event, item.id)}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (
                      event.detail === 0 ||
                      (event.nativeEvent as PointerEvent).pointerType === 'touch'
                    )
                      selection.toggle(item.id, !selection.selected.has(item.id), event.shiftKey);
                  }}
                  onChange={() => {}}
                />
              ),
            }
          : undefined
      }
      rowAttributes={(item) => ({
        className: 'clickable',
        tabIndex: 0,
        'data-selection-row': item.id,
        'aria-selected': selection.selected.has(item.id),
        onClick: (event) => {
          if (!(event.target as HTMLElement).closest('a,button,input'))
            location.hash = `${base}/${item.id}`;
        },
        onKeyDown: (event) => {
          if (event.target === event.currentTarget && event.key === 'Enter') {
            event.preventDefault();
            location.hash = `${base}/${item.id}`;
          }
        },
        onContextMenu: canSelect
          ? (event) => {
              if ((event.target as HTMLElement).closest('a,button,input')) return;
              event.preventDefault();
              if (!selection.selected.has(item.id)) selection.setSelected(new Set([item.id]));
              setMenu({
                x: Math.max(8, Math.min(event.clientX, innerWidth - 320)),
                y: Math.max(8, Math.min(event.clientY, innerHeight - 240)),
              });
            }
          : undefined,
      })}
    >
      {canSelect && (
        <RegistrySelectionActions
          count={selection.selected.size}
          actions={[
            ...(canPay
              ? [
                  {
                    label: translate(
                      direction === 'outgoing'
                        ? 'bulk.allocateReceipt'
                        : 'bulk.allocateDisbursement',
                    ),
                    onClick: distribute,
                    problem,
                  },
                ]
              : []),
            ...(canDownload
              ? [
                  {
                    label: translate('ui.downloadZip'),
                    problem: archiveProblem || selectionProblem,
                    onClick: () => {
                      setMenu(undefined);
                      setPdfInvoices([...chosen]);
                    },
                  },
                ]
              : []),
          ]}
          onClear={selection.clear}
          menu={menu}
          onCloseMenu={() => setMenu(undefined)}
        />
      )}
      {pdfInvoices && (
        <InvoicePdfArchiveDialog
          invoices={pdfInvoices}
          session={session}
          onClose={() => setPdfInvoices(undefined)}
        />
      )}
      {paying && (
        <InvoicePaymentPicker
          balance={paying[0]}
          balances={paying}
          session={session}
          onClose={() => setPaying(undefined)}
          onSaved={() => {
            setPaying(undefined);
            selection.clear();
            registry.refresh();
            setNotice(
              translate(direction === 'outgoing' ? 'bulk.receiptSaved' : 'bulk.disbursementSaved'),
            );
          }}
        />
      )}
    </RegistryView>
  );
}
