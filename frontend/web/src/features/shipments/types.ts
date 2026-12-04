import type { ShipmentRouteSegment } from '../routes/types';
import type { Shipment, ContainerFact } from '../../shared/api/bff';
export type { Shipment, ContainerFact };
export interface Item {
  id: string;
  revision: number;
  shipment_id: string;
  container_type_code: string;
  container_ownership: 'SOC' | 'COC';
  planned_quantity: number;
  created_quantity: number;
  pending_quantity: number;
  available_quantity: number;
  excess_quantity: number;
}
/** Страница плана контейнеров; plan_revision передаётся при добавлении позиции. */
export interface ContainerPlanPage {
  items: Item[];
  unplanned_items: ContainerFact[];
  plan_revision: number;
}
export type { CreationOperation as Operation } from '../../shared/api/bff';
