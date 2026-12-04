import { type ColumnFilter } from '../registry/registryFilters';
export interface CounterpartyRegistryQuery {
  filters?: ColumnFilter[];
  sort: string;
  descending: boolean;
}
