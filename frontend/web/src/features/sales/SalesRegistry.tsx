import type { Inquiry, SalesCard, SalesSettings } from '../../shared/api/bff';
import { SalesWorkFilters } from './SalesWorkFilters';
import { toggleWorkFilter } from './salesWorkFilterState';
import { NextActionDate } from './NextActionDate';
import type { Session } from '../../shared/api/session';
import { EmployeeName } from '../../shared/profile/EmployeeName';
import { type RegistryColumn } from '../registry/RegistryTable';
import { restoreColumnFilters, type ColumnFilter } from '../registry/registryFilters';
import { RegistryView, useRegistry } from '../registry/useRegistry';
import { useLocalization } from '../localization/Localization';
import type { SalesEntity, SalesResource } from './types';
// Строка реестра продаж из BFF: карточка или запрос, клиент и номер поставки запроса.
type SalesRegistryItem = SalesEntity & { customer_name?: string; shipment_number?: string };
type SalesQuery = { sort: string; descending: boolean; filters?: ColumnFilter[] };
function restoreSalesQuery(raw: unknown): SalesQuery {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    sort: typeof value.sort === 'string' && value.sort.length <= 64 ? value.sort : 'id',
    descending: value.descending === true,
    filters: restoreColumnFilters(value.filters),
  };
}

const baseRoute = (resource: SalesResource) => (resource === 'cards' ? '/sales' : '/inquiries');
export function SalesRegistry({
  resource,
  session,
  active,
  customer,
  settings,
  title = true,
}: {
  resource: SalesResource;
  session: Session;
  active: boolean;
  customer?: string;
  settings: SalesSettings;
  title?: boolean;
}) {
  const { translate } = useLocalization();
  const registry = useRegistry<SalesRegistryItem, SalesQuery>({
    registry: `sales/${resource}`,
    session,
    active,
    preference: `sales-${resource}`,
    initialQuery: {
      sort: resource === 'cards' ? 'next_action_date' : 'number',
      descending: false,
    },
    restoreQuery: restoreSalesQuery,
    endpoint: `/api/v1/sales/${resource}/list`,
    params: customer ? { customer_id: customer } : undefined,
  });
  const { query, setQuery } = registry;
  const stageNames = new Map<string, string>();
  if (resource === 'cards') {
    for (const stage of settings.stages) {
      const id = stage.id;
      if (!stageNames.has(id)) stageNames.set(id, stage.name);
    }
  }
  const definitions: RegistryColumn<SalesRegistryItem>[] = [
    ...(resource === 'inquiries'
      ? [
          {
            id: 'number',
            sort: 'number',
            filterFields: ['number'],
            labelKey: 'sales.inquiry' as const,
            required: true,
            width: 180,
            render: (item: SalesEntity) => (item as Inquiry).number,
          },
        ]
      : []),
    {
      id: 'customer',
      filterFields: ['customer_id'],
      labelKey: 'sales.customer',
      required: resource === 'cards',
      width: 280,
      render: (item) => item.customer_name ?? translate('lookup.counterpartyUnavailable'),
    },
    {
      id: 'manager',
      filterFields: ['manager_subject'],
      labelKey: 'sales.manager',
      width: 220,
      render: (item) => <EmployeeName subject={item.manager_subject} session={session} />,
    },
    ...(resource === 'cards'
      ? [
          {
            id: 'stage',
            sort: 'stage_id',
            filterFields: ['stage_id'],
            labelKey: 'sales.stage' as const,
            width: 200,
            render: (item: SalesEntity) => stageNames.get((item as SalesCard).stage_id) ?? '—',
          },
          {
            id: 'next_action',
            sort: 'next_action',
            filterFields: ['next_action', 'next_action_date'],
            labelKey: 'sales.nextAction' as const,
            width: 260,
            render: (item: SalesEntity) => {
              const card = item as SalesCard;
              return (
                <div className="sales-registry-action">
                  <span>{card.next_action || '—'}</span>
                  {card.next_action_date && <NextActionDate date={card.next_action_date} />}
                </div>
              );
            },
          },
        ]
      : [
          {
            id: 'status',
            sort: 'status',
            filterFields: ['status'],
            labelKey: 'sales.status' as const,
            width: 180,
            render: (item: SalesEntity) => translate(`sales.status.${(item as Inquiry).status}`),
          },
          {
            id: 'cargo',
            sort: 'cargo_description',
            filterFields: ['cargo_description'],
            labelKey: 'sales.cargo' as const,
            width: 300,
            render: (item: SalesEntity) => (item as Inquiry).cargo_description || '—',
          },
          {
            id: 'shipment',
            filterFields: ['shipment_id'],
            labelKey: 'registryField.shipmentNumber' as const,
            width: 160,
            render: (item: SalesRegistryItem) =>
              (item as Inquiry).shipment_id && session.permissions.includes('shipments.read') ? (
                <a
                  className="link"
                  href={`#/shipments/${(item as Inquiry).shipment_id}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  {item.shipment_number ?? translate('sales.openShipment')}
                </a>
              ) : (
                '—'
              ),
          },
        ]),
  ];
  return (
    <RegistryView
      registry={registry}
      columns={definitions}
      title={
        title ? translate(resource === 'cards' ? 'sales.funnel' : 'sales.inquiries') : undefined
      }
      actions={
        session.permissions.includes('sales.write') && (
          <a
            className="button primary"
            href={`#${baseRoute(resource)}/new${customer ? `/${customer}` : ''}`}
          >
            {translate(resource === 'cards' ? 'sales.newCard' : 'sales.newInquiry')}
          </a>
        )
      }
      emptyTitle={translate('sales.empty')}
      onOpen={(item) => {
        location.hash = `${baseRoute(resource)}/${item.id}`;
      }}
    >
      {resource === 'cards' && (
        <SalesWorkFilters
          session={session}
          filters={query.filters}
          onToggle={(filter) =>
            setQuery((old) => ({ ...old, filters: toggleWorkFilter(old.filters, filter) }))
          }
        />
      )}
    </RegistryView>
  );
}
