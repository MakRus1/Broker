import { filterRequest, type ColumnFilter } from '../registry/registryFilters';
export type CounterpartySort = string;
import type { RegistryCursor } from '../registry/registryCursor';
export type CounterpartyRegistryCursor = RegistryCursor;
export interface CounterpartyRegistryQuery {
  filters?: ColumnFilter[];
  sort: CounterpartySort;
  descending: boolean;
}
