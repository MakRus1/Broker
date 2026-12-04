import { filterRequest, type ColumnFilter } from '../registry/registryFilters';
export type RegistrySort = string;
import type { RegistryCursor } from '../registry/registryCursor';
export type { RegistryCursor };
export interface RouteFilterGroup {
  filters: ColumnFilter[];
}
export interface RegistryQuery {
  route_filters?: RouteFilterGroup[];
  filters?: ColumnFilter[];
  sort: RegistrySort;
  descending: boolean;
}
export const initialRegistryQuery: RegistryQuery = { sort: 'container_number', descending: false };
export function registryRequest(query: RegistryQuery, cursor?: RegistryCursor) {
  return {
    ...query,
    filters: filterRequest(query.filters),
    route_filters: query.route_filters?.map((group) => ({ filters: filterRequest(group.filters) })),
    limit: 50,
    ...(cursor ? { cursor } : {}),
  };
}
