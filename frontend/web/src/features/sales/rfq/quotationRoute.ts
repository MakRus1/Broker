import type { LogisticsShipmentRouteSegment, Rfq } from '../../../shared/api/bff';

// Object key order and omitted optional fields must not make a route appear changed.
function routeSnapshot(value: unknown): string {
  return JSON.stringify(value, (_key, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item))
      return Object.fromEntries(
        Object.entries(item)
          .filter(([, field]) => field != null)
          .sort(([a], [b]) => a.localeCompare(b)),
      );
    return item;
  });
}

export function quotationRouteState(rfq: Rfq, segments: LogisticsShipmentRouteSegment[]) {
  if (segments.length === 0) return 'removed';
  const segmentId = rfq.input.route_segment_id;
  const current = segments.find((segment) => segment.id === segmentId);
  if (!current) return 'removed';
  const snapshot = rfq.route_segment;
  if (current === snapshot) return 'current';
  return routeSnapshot(current) === routeSnapshot(snapshot) ? 'current' : 'changed';
}
