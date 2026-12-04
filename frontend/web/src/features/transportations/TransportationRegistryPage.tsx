import type { Session } from '../../shared/api/session';
import { useLocalization } from '../localization/Localization';
import { restoreTransportationQuery } from '../registry/registryQueryPreferences';
import { RegistryView, useRegistry } from '../registry/useRegistry';
import { type RegistryCursor } from '../registry/registryCursor';
import { useRouteRegistryFilters } from '../routes/RouteRegistryFilters';
import { transportationColumns } from './TransportationTable';
import { initialRegistryQuery } from './transportationRegistry';
import type { Transportation } from './types';

// Web BFF сам подставляет номер поставки и клиента, учитывая права пользователя.
type Page = {
  items: Transportation[];
  next_cursor?: RegistryCursor;
  shipments?: { id: string; number: string; customer_name?: string }[];
  unavailable?: ('shipments' | 'customers')[];
};
function rows(page: Page): Transportation[] {
  const shipmentById = new Map((page.shipments ?? []).map((item) => [item.id, item]));
  const shipmentsUnavailable = page.unavailable?.includes('shipments') ?? false;
  const customersUnavailable = page.unavailable?.includes('customers') ?? false;
  return page.items.map((item) => {
    const shipment = shipmentById.get(item.shipment_id);
    return {
      ...item,
      shipment_number: shipment?.number,
      customer_name: shipment?.customer_name,
      shipment_unavailable: shipmentsUnavailable,
      customer_unavailable: shipmentsUnavailable || (Boolean(shipment) && customersUnavailable),
    };
  });
}

export function TransportationRegistry({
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
  const registry = useRegistry<Transportation, typeof initialRegistryQuery, Page>({
    registry: 'transportations',
    session,
    active,
    readable: session.permissions.includes('transportations.read'),
    refreshVersion,
    preference: 'transportations',
    initialQuery: initialRegistryQuery,
    restoreQuery: restoreTransportationQuery,
    endpoint: '/api/v1/transportations/list',
    select: rows,
    onError,
  });
  const routeFilters = useRouteRegistryFilters(session, registry.query, (route_filters) =>
    registry.setQuery((old) => ({ ...old, route_filters })),
  );
  return (
    <RegistryView
      registry={registry}
      columns={transportationColumns}
      page
      hidden={!active}
      className="transportation-registry"
      title={translate('nav.transportations')}
      emptyTitle={translate('empty.transportations')}
      onOpen={(item) => {
        location.hash = `/transportations/${item.id}`;
      }}
      customFilters={{ route: routeFilters.button }}
      filterSummary={routeFilters.toolbar}
    >
      {routeFilters.editor}
      {registry.items.some((item) => item.shipment_unavailable || item.customer_unavailable) && (
        <p className="route-notice" role="status">
          {translate('transportations.referencesUnavailable')}
        </p>
      )}
    </RegistryView>
  );
}
