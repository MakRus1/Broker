import type { MessageKey } from '../../../../shared/i18n/catalog';

/** Подписи полей поставки и её плановых позиций в истории. */
export const shipmentHistoryFields: Readonly<Record<string, MessageKey>> = {
  number: 'registryField.shipmentNumber',
  status: 'registryField.status',
  customer_id: 'field.customer',
  recipient_id: 'shipment.recipient',
  logist: 'shipment.logist',
  shipment_date: 'registryField.shipment_date',
  cargo_description: 'shipment.cargoDescription',
  incoterms: 'sales.incoterms',
  carriage_terms: 'shipment.carriageTerms',
  loading: 'shipment.loading',
  delivery_city: 'shipment.deliveryCity',
  delivery_country: 'sales.delivery_country',
  delivery_address: 'shipment.deliveryAddress',
  reference: 'shipment.note',
  container_type_code: 'registryField.container_type',
  container_ownership: 'registryField.container_ownership',
  planned_quantity: 'shipment.plannedQuantity',
};
