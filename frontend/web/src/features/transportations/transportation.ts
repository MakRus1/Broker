import { translate, type Locale, type MessageKey } from '../../../../shared/i18n/catalog';
import { registryValueLabel } from '../registry/registryLabels';
import { transportationTypes } from '../routes/logisticsLabels';
import type { HistoryValueFormat } from '../../shared/ui/record/HistoryChanges';
import type { RouteSegment, SaveRouteSegmentRequest, Transportation } from '../../shared/api/bff';

// Участок в форме перевозки: план, море и авиа приходят из поставки, факты — отдельными командами.
export type PlannedRouteSegment = Omit<RouteSegment, 'actual_departure_at' | 'actual_arrival_at'>;

export function currentRouteSegmentId(segments: readonly RouteSegment[]) {
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const stage = segments[index];
    if (stage.actual_arrival_at) return undefined;
    if (stage.actual_departure_at) return stage.id;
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
  if (segment.mode === 'rail' || segment.mode === 'international_rail') {
    const station =
      point === 'origin' ? segment.rail?.origin_station : segment.rail?.destination_station;
    return station ?? { name: '', country_code: '' };
  }
  if (
    (segment.mode === 'road' || segment.mode === 'pickup') &&
    point === 'destination' &&
    segment.pickup
  )
    return {
      name: segment.pickup.delivery_city ?? '',
      country_code: segment.pickup.delivery_country ?? '',
    };
  return point === 'origin'
    ? { name: segment.plan?.origin_name ?? '', country_code: segment.plan?.origin_country ?? '' }
    : {
        name: segment.plan?.destination_name ?? '',
        country_code: segment.plan?.destination_country ?? '',
      };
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
  if (!value) return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })
    : '—';
}
// Данные перевозки по участку в том виде, в котором их сохраняет Logistics.
export function segmentDetails(value: PlannedRouteSegment) {
  const road = value.international_road && { ...value.international_road };
  if (road?.planned_border_crossings) {
    const crossings = road.planned_border_crossings.map((name) => name.trim()).filter(Boolean);
    road.planned_border_crossings = crossings.length ? crossings : undefined;
  }
  return {
    ...(value.contractor_id ? { contractor_id: value.contractor_id } : {}),
    ...(value.mode === 'sea' && value.sea_unloading_date
      ? { sea_unloading_date: value.sea_unloading_date }
      : {}),
    ...(value.rail && Object.values(value.rail).some((field) => field !== undefined)
      ? { rail: { ...value.rail } }
      : {}),
    ...(road && Object.values(road).some((field) => field !== undefined)
      ? { international_road: road }
      : {}),
    ...(value.pickup && Object.values(value.pickup).some((field) => field !== undefined)
      ? { pickup: { ...value.pickup } }
      : {}),
  };
}

// Участки, данные которых изменились: каждый сохраняется своей командой.
export function changedSegments(
  before: readonly PlannedRouteSegment[],
  after: readonly PlannedRouteSegment[],
) {
  const original = new Map(before.map((stage) => [stage.id, stage]));
  return after.filter((stage) => {
    const previous = original.get(stage.id);
    return (
      !previous ||
      JSON.stringify(segmentDetails(previous)) !== JSON.stringify(segmentDetails(stage))
    );
  });
}

export function segmentSaveRequest(
  transportationId: string,
  revision: number,
  segment: PlannedRouteSegment,
): SaveRouteSegmentRequest {
  return {
    transportation_id: transportationId,
    route_segment_id: segment.id,
    expected_revision: revision,
    ...segmentDetails(segment),
  };
}
export const historyActions = {
  create_transportation: 'transport.transportationCreated',
  update_transportation: 'transport.detailsChanged',
  save_route_segment: 'transport.routeChanged',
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
