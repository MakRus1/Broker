import type { Transportation } from '../../shared/api/bff';
import type { Session } from '../../shared/api/session';
import { useLocalization } from '../localization/Localization';
import { restoreTransportationQuery } from '../registry/registryQueryPreferences';
import { RegistryView, useRegistry } from '../registry/useRegistry';
import { useRouteRegistryFilters } from '../routes/RouteRegistryFilters';
import { transportationColumns } from './TransportationTable';
import { initialRegistryQuery } from './transportationRegistry';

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
  const registry = useRegistry<Transportation, typeof initialRegistryQuery>({
    registry: 'transportations',
    session,
    active,
    readable: session.permissions.includes('transportations.read'),
    refreshVersion,
    preference: 'transportations',
    initialQuery: initialRegistryQuery,
    restoreQuery: restoreTransportationQuery,
    endpoint: '/api/v1/transportations/list',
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
    </RegistryView>
  );
}
