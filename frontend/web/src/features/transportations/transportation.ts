import { translate, type Locale, type MessageKey } from '../../../../shared/i18n/catalog';
import { registryValueLabel } from '../registry/registryLabels';
import { transportationTypes } from '../routes/logisticsLabels';
import { type Transportation } from './types';
import type { HistoryValueFormat } from '../../shared/ui/record/HistoryChanges';

export type RouteSegment = Transportation['route_segments'][number];
export type PlannedRouteSegment = Omit<RouteSegment, 'actual_departure_at' | 'actual_arrival_at'>;

export function currentRouteSegmentId(segments: readonly RouteSegment[]) {
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const stage = segments[index];
    if (stage.inherited === false) continue;
    if (stage.actual_arrival_at || stage.actual_arrival_date) return undefined;
    if (stage.actual_departure_at || stage.actual_departure_date) return stage.id;
  }
  return undefined;
}

// Вычисляем подписи, не копируя станции в свободные пункты маршрута.
export function routePoint(segment: RouteSegment, point: 'origin' | 'destination') {
  if (segment.mode === 'sea')
    return (
      (point === 'origin' ? segment.sea?.pol : segment.sea?.pod) ?? { name: '', country_code: '' }
    );
  if (segment.mode === 'air')
    return (
      (point === 'origin' ? segment.air?.origin_airport : segment.air?.destination_airport) ?? {
        name: '',
        country_code: '',
      }
    );
  const station =
    point === 'origin' ? segment.rail?.origin_station : segment.rail?.destination_station;
  if (segment.mode === 'rail' || segment.mode === 'international_rail')
    return station ?? { name: '', country_code: '' };
  if (
    (segment.mode === 'road' || segment.mode === 'pickup') &&
    point === 'destination' &&
    segment.pickup
  )
    return {
      name: segment.pickup.delivery_city ?? '',
      country_code: segment.pickup.delivery_country ?? '',
    };
  return segment[point] ?? { name: '', country_code: '' };
}

export function routeDirection(segment: RouteSegment, locale: Locale = 'ru'): string {
  const plannedDirection =
    segment.plan && (segment.plan.origin_name || segment.plan.destination_name)
      ? `${segment.plan.origin_name || translate(locale, 'transport.pointMissing')} → ${segment.plan.destination_name || translate(locale, 'transport.pointMissing')}`
      : undefined;
  if (segment.mode === 'international_road')
    return segment.international_road?.loading_terminal_id ||
      segment.international_road?.loading_address
      ? translate(locale, 'transport.loadingSpecified')
      : (plannedDirection ?? translate(locale, 'transport.loadingMissing'));
  if (segment.mode === 'road' || segment.mode === 'pickup')
    return (
      segment.pickup?.delivery_city ||
      segment.pickup?.delivery_address ||
      plannedDirection ||
      translate(locale, 'transport.deliveryMissing')
    );
  const fallback =
    segment.mode === 'rail' || segment.mode === 'international_rail'
      ? translate(locale, 'transport.stationMissing')
      : translate(locale, 'transport.pointMissing');
  if (
    !routePoint(segment, 'origin').name &&
    !routePoint(segment, 'destination').name &&
    plannedDirection
  )
    return plannedDirection;
  return `${routePoint(segment, 'origin').name || fallback} → ${routePoint(segment, 'destination').name || fallback}`;
}

export function localDateTime(value?: string): string {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function utcDateTime(value: string, locale: Locale = 'ru'): string {
  const date = new Date(value);
  const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (
    !parts ||
    Number(parts[1]) < 1 ||
    !Number.isFinite(date.getTime()) ||
    [
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    ].some((part, index) => part !== Number(parts[index + 1] ?? 0))
  )
    throw new Error(translate(locale, 'transport.invalidDateTime'));
  return date.toISOString().replace('.000Z', 'Z');
}
export function formatDate(value?: string, locale: Locale = 'ru'): string {
  return value
    ? new Date(value).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
    : '—';
}
export function routeSegment(value: RouteSegment): PlannedRouteSegment {
  const road = value.international_road && { ...value.international_road };
  if (road?.planned_border_crossings) {
    const crossings = road.planned_border_crossings.map((name) => name.trim()).filter(Boolean);
    road.planned_border_crossings = crossings.length ? crossings : undefined;
  }
  return {
    ...(value.rail
      ? { rail: { ...value.rail } }
      : (value.mode === 'rail' || value.mode === 'international_rail') &&
          (value.planned_departure_at ||
            value.planned_arrival_at ||
            value.actual_departure_at ||
            value.actual_arrival_at)
        ? {
            rail: {
              ...(value.planned_departure_at
                ? { etd: localDateTime(value.planned_departure_at).slice(0, 10) }
                : {}),
              ...(value.planned_arrival_at
                ? { eta: localDateTime(value.planned_arrival_at).slice(0, 10) }
                : {}),
              ...(value.actual_departure_at
                ? { departure_date: localDateTime(value.actual_departure_at).slice(0, 10) }
                : {}),
              ...(value.actual_arrival_at
                ? { arrival_date: localDateTime(value.actual_arrival_at).slice(0, 10) }
                : {}),
            },
          }
        : {}),
    ...(road && Object.values(road).some((field) => field !== undefined)
      ? { international_road: road }
      : {}),
    ...(value.pickup ? { pickup: { ...value.pickup } } : {}),
    ...(value.mode === 'sea' && value.sea_unloading_date !== undefined
      ? { sea_unloading_date: value.sea_unloading_date }
      : {}),
    actual_departure_date: value.actual_departure_date,
    actual_arrival_date: value.actual_arrival_date,
    id: value.id,
    mode: value.mode,
    ...(value.origin && value.mode !== 'rail' && value.mode !== 'international_rail'
      ? { origin: { ...value.origin } }
      : {}),
    ...(value.destination && value.mode !== 'rail' && value.mode !== 'international_rail'
      ? { destination: { ...value.destination } }
      : {}),
    ...(value.contractor_id ? { contractor_id: value.contractor_id } : {}),
    ...(value.planned_departure_at ? { planned_departure_at: value.planned_departure_at } : {}),
    ...(value.planned_arrival_at ? { planned_arrival_at: value.planned_arrival_at } : {}),
  };
}
export function routeRequest(
  id: string,
  revision: number,
  route_segments: PlannedRouteSegment[],
  locale: Locale = 'ru',
) {
  if (!route_segments.length || route_segments.length > 32)
    throw new Error(translate(locale, 'transport.routeSize'));
  if (
    new Set(route_segments.map((route_segment) => route_segment.id)).size !== route_segments.length
  )
    throw new Error(translate(locale, 'transport.uniqueLegs'));
  return {
    transportation_id: id,
    expected_revision: revision,
    route_segments: route_segments.map((route_segment) => {
      const result = routeSegment(route_segment);
      for (const point of [result.origin, result.destination]) {
        if (!point) continue;
        point.name = point.name.trim();
        point.country_code = point.country_code.trim().toUpperCase();
        if (point.country_code && !/^[A-Z]{2}$/.test(point.country_code))
          throw new Error(translate(locale, 'transport.countryCode'));
      }
      for (const value of [route_segment.planned_departure_at, route_segment.planned_arrival_at]) {
        if (value && !Number.isFinite(new Date(value).getTime()))
          throw new Error(translate(locale, 'transport.invalidPlannedDate'));
      }
      if (
        route_segment.planned_departure_at &&
        route_segment.planned_arrival_at &&
        new Date(route_segment.planned_departure_at) > new Date(route_segment.planned_arrival_at)
      )
        throw new Error(translate(locale, 'transport.departureAfterArrival'));
      return result;
    }),
  };
}
export const historyActions = {
  create_transportation: 'transport.transportationCreated',
  update_transportation: 'transport.detailsChanged',
  set_route: 'transport.routeChanged',
  record_actual: 'transport.actualRecorded',
  correct_actual: 'transport.actualCorrected',
} as const;

/** Подписи полей карточки перевозки в истории. */
export const transportationHistoryFields: Readonly<Record<string, MessageKey>> = {
  type: 'registryField.type',
  container_number: 'registryField.container_number',
  container_type_code: 'registryField.container_type',
  container_iso_code: 'forms.containerIsoCode',
  container_ownership: 'forms.containerOwnership',
  hazardous: 'registryField.hazardous',
};

/** Тип без перевода берётся из справочника типов, опасный груз — своими словами. */
export const transportationHistoryFormat: HistoryValueFormat = (change, values, locale) => {
  if (change.field === 'type' && values.length)
    return (
      registryValueLabel('type', values[0], locale) ??
      transportationTypes[values[0] as keyof typeof transportationTypes] ??
      values[0]
    );
  if (change.field === 'hazardous' && values.length)
    return translate(
      locale,
      values[0] === 'true' ? 'transport.hazardousYes' : 'transport.hazardousNo',
    );
  return undefined;
};

export function transportationTitle(
  value: Pick<Transportation, 'container_number' | 'type'>,
  locale: Locale = 'ru',
): string {
  return (
    value.container_number ||
    `${registryValueLabel('type', value.type, locale) ?? transportationTypes[value.type]} · ${translate(locale, 'transport.noNumber')}`
  );
}

export function containerNumberWarning(value: string, locale: Locale = 'ru'): string {
  const number = value.trim().toUpperCase();
  if (!number || /^[A-Z]{4}[0-9]{7}$/.test(number)) return '';
  return translate(locale, 'transport.containerWarning');
}
