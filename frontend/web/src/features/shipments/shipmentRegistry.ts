import { filterRequest, type ColumnFilter } from '../registry/registryFilters';
export type ShipmentSort = string;
import type { RegistryCursor } from '../registry/registryCursor';
export type ShipmentRegistryCursor = RegistryCursor;
export interface ShipmentRegistryQuery {
  route_filters?: { filters: ColumnFilter[] }[];
  filters?: ColumnFilter[];
  sort: ShipmentSort;
  descending: boolean;
}
export const initialShipmentQuery: ShipmentRegistryQuery = {
  sort: 'shipment_date',
  descending: true,
};
export function shipmentRegistryRequest(
  query: ShipmentRegistryQuery,
  cursor?: ShipmentRegistryCursor,
) {
  return {
    ...query,
    filters: filterRequest(query.filters),
    route_filters: query.route_filters?.map((group) => ({ filters: filterRequest(group.filters) })),
    limit: 50,
    ...(cursor ? { cursor } : {}),
  };
}
