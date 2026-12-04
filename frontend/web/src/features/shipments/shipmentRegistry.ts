import { type ColumnFilter } from '../registry/registryFilters';
export interface ShipmentRegistryQuery {
  route_filters?: { filters: ColumnFilter[] }[];
  filters?: ColumnFilter[];
  sort: string;
  descending: boolean;
}
export const initialShipmentQuery: ShipmentRegistryQuery = {
  sort: 'shipment_date',
  descending: true,
};
