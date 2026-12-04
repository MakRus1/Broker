import { useRouteRegistryFilters } from '../routes/RouteRegistryFilters';
import { useEffect } from 'react';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import { request } from '../../shared/api/http';
import type { Session } from '../../shared/api/session';
import type { Counterparty } from '../counterparties/CustomerSelect';
import { useLocalization } from '../localization/Localization';
import { type RegistryColumn } from '../registry/RegistryTable';
import { restoreShipmentQuery } from '../registry/registryQueryPreferences';
import { RegistryView, useRegistry } from '../registry/useRegistry';
import { initialShipmentQuery } from './shipmentRegistry';
import type { Shipment } from './types';
// Строка реестра поставок из BFF: поставка и название клиента.
type ShipmentRegistryRow = Shipment & { customer_name?: string };
import { RegistryRoute } from '../routes/RegistryRoute';
import { sharedRouteDirection } from '../routes/SharedRouteDetails';

export function ShipmentRegistry({
  session,
  active,
  refreshVersion,
  customers,
  onCustomersLoaded,
  onError,
}: {
  session: Session;
  active: boolean;
  refreshVersion: number;
  customers: Counterparty[];
  onCustomersLoaded: (items: Counterparty[]) => void;
  onError: (error: unknown) => void;
}) {
  const { translate, locale } = useLocalization();
  const registry = useRegistry<ShipmentRegistryRow, typeof initialShipmentQuery>({
    registry: 'shipments',
    session,
    active,
    readable: session.permissions.includes('shipments.read'),
    refreshVersion,
    preference: 'shipments',
    initialQuery: initialShipmentQuery,
    restoreQuery: restoreShipmentQuery,
    endpoint: '/api/v1/shipments/list',
    onError,
  });
  const { query, setQuery } = registry;
  // Колонка клиента берёт название из строки. Этот запрос только пополняет общий список
  // клиентов приложения, по которому карточка поставки показывает клиента.
  useEffect(() => {
    if (!session.permissions.includes('counterparties.read')) return;
    const ids = [...new Set(registry.items.map((item) => item.customer_id))]
      .filter((id) => !customers.some((item) => item.id === id))
      .slice(0, 100);
    if (!ids.length) return;
    const controller = new AbortController();
    void request<{ items: Counterparty[] }>(
      '/api/v1/counterparties/list',
      session,
      { filters: [{ field: 'id', values: ids }], limit: 100 },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted && result.items.length) onCustomersLoaded(result.items);
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) onError(reason);
      });
    return () => controller.abort();
  }, [session, registry.items, customers, onCustomersLoaded, onError]);
  const routeFilters = useRouteRegistryFilters(
    session,
    query,
    (route_filters) => setQuery((old) => ({ ...old, route_filters })),
    'shipments',
  );
  const canCreate = session.permissions.includes('shipments.create');
  const createShipment = () => {
    location.hash = '/shipments/new/' + crypto.randomUUID();
  };
  const columns: RegistryColumn<ShipmentRegistryRow>[] = [
    {
      id: 'number',
      labelKey: 'field.shipment',
      width: 180,
      required: true,
      sort: 'number',
      render: (item) => (
        <a
          className="link"
          href={`#/shipments/${item.id}`}
          onClick={(event) => event.stopPropagation()}
        >
          {item.number}
        </a>
      ),
    },
    {
      id: 'shipment_date',
      labelKey: 'field.shipmentDate',
      width: 190,
      sort: 'shipment_date',
      render: (item) =>
        item.shipment_date ? CalendarDate.fromISO(item.shipment_date).toDisplayString() : '—',
    },
    {
      id: 'customer',
      filterFields: ['customer_id'],
      labelKey: 'field.customer',
      width: 280,
      render: (item) => item.customer_name ?? translate('lookup.counterpartyUnavailable'),
    },
    {
      id: 'route',
      // Без фильтра колонки: маршрут фильтруется отдельным фильтром маршрута.
      filterFields: false,
      labelKey: 'shipment.routeTitle',
      width: 320,
      render: (item) => (
        <RegistryRoute
          segments={item.route_segments?.map((segment) => ({
            id: segment.id,
            type: segment.type,
            direction: sharedRouteDirection(segment, locale),
          }))}
        />
      ),
    },
    {
      id: 'cargo_description',
      labelKey: 'field.cargo',
      width: 340,
      sort: 'cargo_description',
      render: (item) => item.cargo_description || '—',
    },
    {
      id: 'status',
      labelKey: 'field.status',
      width: 180,
      sort: 'status',
      render: (item) => <span className="badge">{item.status || '—'}</span>,
    },
  ];

  return (
    <RegistryView
      registry={registry}
      columns={columns}
      page
      hidden={!active}
      className="shipment-registry"
      title={translate('nav.shipments')}
      actions={
        canCreate && (
          <button className="primary" onClick={createShipment}>
            {translate('action.createShipment')}
          </button>
        )
      }
      emptyTitle={translate(canCreate ? 'registry.firstShipment' : 'empty.shipments')}
      create={
        canCreate
          ? { label: translate('action.createShipment'), onClick: createShipment }
          : undefined
      }
      onOpen={(item) => {
        location.hash = `/shipments/${item.id}`;
      }}
      customFilters={{ route: routeFilters.button }}
      filterSummary={
        <>
          {routeFilters.toolbar}
          <span className="registry-loaded-count" role="status">
            {translate('common.loaded', { count: registry.page.count })}
          </span>
        </>
      }
    >
      {routeFilters.editor}
    </RegistryView>
  );
}
