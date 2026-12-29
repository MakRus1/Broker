import type { TransportLocation } from '../../shared/api/bff';
import { useState } from 'react';
import { useLocalization } from '../localization/Localization';
import { registryValueLabel } from '../registry/registryLabels';
import { RouteIcon } from '../routes/RouteIcon';
import './registryRoute.css';

export type RegistryRouteLocation = Partial<TransportLocation> & {
  country?: string;
  address?: string;
};

export interface RegistryRouteLeg {
  id: string;
  type: string;
  direction: string;
  detail?: string;
  from?: string;
  to?: string;
  toLabel?: string;
  fromLocation?: RegistryRouteLocation;
  toLocation?: RegistryRouteLocation;
}

function sameJunction(previous: RegistryRouteLeg, next: RegistryRouteLeg) {
  if (!previous.to?.trim() || previous.to !== next.from) return false;
  const end = previous.toLocation;
  const start = next.fromLocation;
  // Совпадения названия недостаточно, если расходятся данные справочника или плана.
  const country = (point?: RegistryRouteLocation) =>
    point?.country_code?.trim() || point?.country?.trim();
  if (country(end) && country(start) && country(end) !== country(start)) return false;
  const fields = ['id', 'code', 'country_code', 'country', 'kind', 'address'] as const;
  return fields.every((field) => {
    const a = end?.[field]?.trim();
    const b = start?.[field]?.trim();
    return !a || !b || a === b;
  });
}

export function compactRouteLabel(segments: RegistryRouteLeg[]) {
  return segments
    .map((segment, index) => {
      if (!index) return segment.direction;
      const destination = segment.to || segment.toLabel;
      if (destination && sameJunction(segments[index - 1], segment)) {
        return ` → ${destination}`;
      }
      return ` · ${segment.direction}`;
    })
    .join('');
}

export function RegistryRoute({
  segments = [],
  compact = false,
}: {
  segments?: RegistryRouteLeg[];
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const { locale, translate } = useLocalization();
  if (!segments.length)
    return <span className="registry-muted">{translate('routeFilter.notSet')}</span>;

  const remaining = segments.length - 1;
  const plural = new Intl.PluralRules(locale).select(remaining);
  const moreLabel =
    plural === 'one'
      ? 'shipment.moreRouteSegmentOne'
      : plural === 'few'
        ? 'shipment.moreRouteSegmentFew'
        : 'shipment.moreRouteSegmentMany';

  const segmentView = (segment: RegistryRouteLeg) => (
    <div className="registry-route-leg">
      <RouteIcon type={segment.type} />
      <div>
        <span>{registryValueLabel('mode', segment.type, locale) ?? segment.type}</span>
        <small>{segment.direction}</small>
        {segment.detail && <small>{segment.detail}</small>}
      </div>
    </div>
  );

  if (compact) {
    const label = compactRouteLabel(segments);
    return (
      <div className="shipment-route" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className="shipment-route-toggle"
          aria-expanded={expanded}
          title={label}
          onClick={() => setExpanded((open) => !open)}
        >
          <span>{label}</span>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
        {expanded && (
          <ol>
            {segments.map((segment) => (
              <li key={segment.id}>{segmentView(segment)}</li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  return (
    <div className="registry-route" onClick={(event) => event.stopPropagation()}>
      {segmentView(segments[0])}
      {segments.length > 1 && (
        <details>
          <summary>{translate(moreLabel, { count: remaining })}</summary>
          <ol>
            {segments.slice(1).map((segment) => (
              <li key={segment.id}>{segmentView(segment)}</li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
