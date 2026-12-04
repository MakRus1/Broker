import { type ColumnFilter } from '../registry/registryFilters';
export interface RouteFilterGroup {
  filters: ColumnFilter[];
}
export interface RegistryQuery {
  route_filters?: RouteFilterGroup[];
  filters?: ColumnFilter[];
  sort: string;
  descending: boolean;
}
export const initialRegistryQuery: RegistryQuery = { sort: 'container_number', descending: false };
