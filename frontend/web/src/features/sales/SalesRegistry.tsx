import { SalesWorkFilters } from './SalesWorkFilters';
import { toggleWorkFilter } from './salesWorkFilterState';
import { NextActionDate } from './NextActionDate';
import { useEffect, useState } from 'react';
import { request } from '../../shared/api/http';
import type { Session } from '../../shared/api/session';
import { EmployeeName } from '../../shared/profile/EmployeeName';
import { type RegistryColumn } from '../registry/RegistryTable';
import { restoreColumnFilters, type ColumnFilter } from '../registry/registryFilters';
import { type RegistryCursor } from '../registry/registryCursor';
import { RegistryView, useRegistry } from '../registry/useRegistry';
import { useLocalization } from '../localization/Localization';
import type { Inquiry, SalesCard, SalesEntity, SalesResource, SalesSettings } from './types';
type SalesRegistryItem = SalesEntity & { shipment_number?: string };
type SalesQuery = { sort: string; descending: boolean; filters?: ColumnFilter[] };
type Page = { items: SalesEntity[]; next_cursor?: RegistryCursor };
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
  const registry = useRegistry<SalesRegistryItem, SalesQuery, Page>({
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
    select: async (result, signal) => {
      const shipmentIds =
        resource === 'inquiries' && session.permissions.includes('shipments.read')
          ? [
              ...new Set(
                result.items.flatMap((item) => {
                  const id = (item as Inquiry).shipment_id;
                  return id ? [id] : [];
                }),
              ),
            ]
          : [];
      if (!shipmentIds.length) return result.items;
      const shipments = await request<{ items: { id: string; number: string }[] }>(
        '/api/v1/shipments/list',
        session,
        { filters: [{ field: 'id', values: shipmentIds }], limit: shipmentIds.length },
        signal,
      ).catch(() => ({ items: [] }));
      const numbers = new Map(shipments.items.map(({ id, number }) => [id, number]));
      return result.items.map((item) => {
        const shipmentId = (item as Inquiry).shipment_id;
        return shipmentId ? { ...item, shipment_number: numbers.get(shipmentId) } : item;
      });
    },
  });
  const { page, query, setQuery } = registry;
  const [names, setNames] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = [...new Set(page.items.map((item) => item.customer_id))];
    if (!ids.length) return;
    const controller = new AbortController();
    request<{ items: { id: string; name: string }[] }>(
      '/api/v1/counterparties/list',
      session,
      { limit: 100, filters: [{ field: 'id', values: ids }] },
      controller.signal,
    )
      .then(({ items }) => {
        if (!controller.signal.aborted)
          setNames(Object.fromEntries(items.map((i) => [i.id, i.name])));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [page.items, session]);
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
      render: (item) => names[item.customer_id] ?? translate('common.loading'),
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
            render: (item: SalesEntity) =>
              settings.stages.find((stage) => stage.id === (item as SalesCard).stage_id)?.name ??
              '—',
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
