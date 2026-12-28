import type { HistoryChange } from '../../shared/api/bff';
import { translate, type Locale, type MessageKey } from '../../../../shared/i18n/catalog';
import { registryValueLabel } from '../registry/registryLabels';

/** Подписи полей поставки, её плановых позиций и участков маршрута в истории. */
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
  included: 'shipmentHistory.inRoute',
  position: 'shipmentHistory.position',
  type: 'registryField.mode',
  'plan.origin_name': 'shipmentHistory.originName',
  'plan.origin_country': 'shipmentHistory.originCountry',
  'plan.origin_address': 'shipmentHistory.originAddress',
  'plan.destination_name': 'shipmentHistory.destinationName',
  'plan.destination_country': 'shipmentHistory.destinationCountry',
  'plan.destination_address': 'shipmentHistory.destinationAddress',
  'plan.departure_date': 'route.planDeparture',
  'plan.arrival_date': 'route.planArrival',
  'sea.pol.name': 'shipment.pol',
  'sea.pod.name': 'shipment.pod',
  'sea.departure_terminal_id': 'route.departureTerminal',
  'sea.arrival_terminal_id': 'route.arrivalTerminal',
  'sea.departure_date': 'route.vesselDeparture',
  'sea.eta': 'route.eta',
  'sea.vessel': 'registryValue.type.vessel',
  'sea.voyage': 'route.voyage',
  'sea.booking.number': 'route.documents.bookingNumber',
  'sea.booking.status': 'route.documents.bookingStatus',
  'sea.booking.placed_date': 'route.documents.placedDate',
  'sea.booking.confirmed_date': 'route.documents.confirmedDate',
  'sea.documents': 'route.documents.bills',
  'sea.original_received.date': 'route.documents.original',
  'sea.telex_release.date': 'route.documents.telex',
  'air.carrier_id': 'registryValue.roles.carrier',
  'air.origin_airport.name': 'registryField.origin_airport',
  'air.destination_airport.name': 'registryField.destination_airport',
  'air.flight_number': 'shipment.flight',
  'air.etd': 'route.etd',
  'air.eta': 'route.eta',
  'air.departure_date': 'route.departureDate',
  'air.arrival_date': 'route.arrivalDate',
  'air.documents': 'route.documents.airWaybills',
};

const bookingStatuses = new Map<string, MessageKey>([
  ['placed', 'route.documents.placed'],
  ['confirmed', 'route.documents.confirmed'],
]);
const legs = new Map<string, MessageKey>([
  ['ocean', 'route.documents.ocean'],
  ['feeder', 'route.documents.feeder'],
]);

/** Значения участков маршрута: тип участка, статус букинга и плечо коносамента. */
export function shipmentHistoryFormat(
  change: HistoryChange,
  values: string[],
  locale: Locale,
): string | undefined {
  if (!values.length) return undefined;
  if (change.subject?.entity !== 'route_segment') return undefined;
  if (change.field === 'type')
    return values.map((value) => registryValueLabel('mode', value, locale) ?? value).join(', ');
  if (change.field === 'sea.booking.status')
    return values
      .map((value) => {
        const key = bookingStatuses.get(value);
        return key ? translate(locale, key) : value;
      })
      .join(', ');
  if (change.field === 'sea.documents')
    return values
      .map((value) =>
        value
          .split(' · ')
          .map((part) => {
            const key = legs.get(part);
            return key ? translate(locale, key) : part;
          })
          .join(' · '),
      )
      .join('\n');
  return undefined;
}

/**
 * Подпись участка в событии: номер участка из самого события (его position), если он
 * менялся, иначе — номер в текущем маршруте. Тип участка — из события или маршрута.
 */
export function routeSegmentName(
  id: string,
  changes: readonly HistoryChange[],
  route: readonly { id: string; type: string }[],
  locale: Locale,
): string {
  const own = (field: string) =>
    changes.find((change) => change.subject?.id === id && change.field === field);
  const value = (field: string) => {
    const change = own(field);
    return change?.after?.[0] ?? change?.before?.[0];
  };
  const eventPosition = value('position');
  const eventType = value('type');
  const index =
    eventPosition == null || eventType == null
      ? route.findIndex((segment) => segment.id === id)
      : -1;
  const position = eventPosition ?? (index < 0 ? undefined : String(index + 1));
  const type = eventType ?? (index < 0 ? undefined : route[index].type);
  const label = type ? (registryValueLabel('mode', type, locale) ?? type) : undefined;
  if (!position) return label ?? `(${translate(locale, 'shipmentHistory.segmentRemoved')})`;
  return label ? `${position} · ${label}` : position;
}
