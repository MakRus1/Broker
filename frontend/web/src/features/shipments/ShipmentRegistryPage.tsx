import type { Shipment, RoutePlan } from '../../shared/api/bff';
import { useRouteRegistryFilters } from '../routes/RouteRegistryFilters';
import { CalendarDate } from '../../shared/dates/CalendarDate';
import type { Session } from '../../shared/api/session';
import { useLocalization } from '../localization/Localization';
import { type RegistryColumn } from '../registry/RegistryTable';
import { restoreShipmentQuery } from '../registry/registryQueryPreferences';
import { RegistryView, useRegistry } from '../registry/useRegistry';
import { initialShipmentQuery } from './shipmentRegistry';
import { RegistryRoute, type RegistryRouteLocation } from '../routes/RegistryRoute';
import './compactShipmentRegistry.css';

// Строка реестра поставок из BFF: поставка и название клиента.
type ShipmentRegistryRow = Shipment & { customer_name?: string };

type RoutePoints = {
  sea?: { pol?: RegistryRouteLocation; pod?: RegistryRouteLocation };
  air?: { origin_airport?: RegistryRouteLocation; destination_airport?: RegistryRouteLocation };
  plan?: RoutePlan;
};

export function shipmentRoutePoints(segment: RoutePoints, missing: string) {
  const origin = segment.sea?.pol ?? segment.air?.origin_airport;
  const destination = segment.sea?.pod ?? segment.air?.destination_airport;
  // Название и признаки стыка берём из одного источника для каждого конца участка.
  const fromLocation = origin?.name?.trim()
    ? origin
    : {
        name: segment.plan?.origin_name,
        country: segment.plan?.origin_country,
        address: segment.plan?.origin_address,
      };
  const toLocation = destination?.name?.trim()
    ? destination
    : {
        name: segment.plan?.destination_name,
        country: segment.plan?.destination_country,
        address: segment.plan?.destination_address,
      };
  const from = fromLocation.name?.trim();
  const to = toLocation.name?.trim();
  const toLabel = to || missing;
  return {
    from,
    to,
    toLabel,
    fromLocation,
    toLocation,
    direction: `${from || missing} → ${toLabel}`,
  };
}

export function ShipmentStatus({ status }: { status?: string }) {
  const value = status?.trim().toLowerCase();
  let tone = 'neutral';
  if (value === 'задержка' || value === 'задержано' || value === 'delayed') tone = 'warning';
  if (value === 'в пути' || value === 'in transit' || value === 'in_transit') tone = 'transit';
  if (value === 'доставлено' || value === 'delivered') tone = 'success';
  return (
    <span className="shipment-status" data-tone={tone} title={status}>
      <span>{status || '—'}</span>
    </span>
  );
}

export function shipmentRegistryColumns(
  missingPoint: string,
  unavailableCustomer: string,
): RegistryColumn<ShipmentRegistryRow>[] {
  return [
    {
      id: 'number',
      labelKey: 'field.shipment',
      width: 130,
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
      width: 182,
      sort: 'shipment_date',
      render: (item) =>
        item.shipment_date ? CalendarDate.fromISO(item.shipment_date).toDisplayString() : '—',
    },
    {
      id: 'customer',
      filterFields: ['customer_id'],
      labelKey: 'field.customer',
      width: 208,
      render: (item) => item.customer_name ?? unavailableCustomer,
    },
    {
      id: 'route',
      // Без фильтра колонки: маршрут фильтруется отдельным фильтром маршрута.
      filterFields: false,
      labelKey: 'shipment.routeTitle',
      width: 403,
      cellClassName: 'shipment-route-cell',
      render: (item) => (
        <RegistryRoute
          compact
          segments={item.route_segments?.map((segment) => ({
            id: segment.id,
            type: segment.type,
            ...shipmentRoutePoints(segment, missingPoint),
          }))}
        />
      ),
    },
    {
      id: 'cargo_description',
      labelKey: 'field.cargo',
      width: 195,
      sort: 'cargo_description',
      render: (item) => item.cargo_description || '—',
    },
    {
      id: 'status',
      labelKey: 'field.status',
      width: 182,
      sort: 'status',
      render: (item) => <ShipmentStatus status={item.status} />,
    },
  ];
}

export function ShipmentRegistry({
  session,
  active,
  refreshVersion,
  onError,
}: {
  session: Session;
  active: boolean;
  refreshVersion: number;
  onError: (error: unknown) => void;
}) {
  const { translate } = useLocalization();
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
  const columns = shipmentRegistryColumns(
    translate('routeFilter.pointNotSet'),
    translate('lookup.counterpartyUnavailable'),
  );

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
