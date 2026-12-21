import type { Shipment } from '../../shared/api/bff';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import type { Session } from '../../shared/api/session';
import { isoDate } from '../../shared/dates/calendar';
import { ShipmentOverview } from './ShipmentOverview';

vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({
    translate: (key: Parameters<typeof translate>[1], values?: Record<string, string | number>) =>
      translate('en', key, values),
  }),
}));

const session: Pick<Session, 'permissions'> = { permissions: [] };

function renderOverview(routeSegments?: Shipment['route_segments']) {
  const shipment: Shipment = {
    id: 'shipment',
    revision: 1,
    number: 'S-1',
    customer_id: 'client',
    shipment_date: isoDate('2026-12-01'),
    status: 'new',
    route_segments: routeSegments ?? [],
  };
  if (routeSegments === undefined) Reflect.deleteProperty(shipment, 'route_segments');

  return renderToStaticMarkup(
    <ShipmentOverview
      active={false}
      shipment={shipment}
      session={session as Session}
      loadFirstItemPage={async () => ({ items: [] })}
      onOpen={() => {}}
    />,
  );
}

describe('shipment overview route facts', () => {
  it('counts mixed route facts while reading each segment once from a frozen array', () => {
    const segments: Shipment['route_segments'] = [
      {
        id: 'first-sea',
        type: 'sea',
        sea: { booking: { status: 'confirmed' }, documents: [{ number: 'BL-1' }] },
      },
      { id: 'second-sea', type: 'sea', sea: { booking: { status: 'placed' } } },
      { id: 'third-sea', type: 'sea' },
      {
        id: 'air',
        type: 'air',
        air: { documents: [{ number: 'AWB-1' }, { number: 'AWB-2' }] },
      },
    ];
    Object.freeze(segments);
    const reads: string[] = [];
    const route = new Proxy(segments, {
      get(target, property, receiver) {
        if (typeof property === 'string' && /^\d+$/.test(property)) reads.push(property);
        return Reflect.get(target, property, receiver);
      },
    });

    const html = renderOverview(route);
    expect(reads).toEqual(['0', '1', '2', '3']);
    expect(html).toContain(translate('en', 'shipment.overviewRouteStages', { count: 4 }));
    expect(html).toContain(
      translate('en', 'shipment.overviewBookings', { confirmed: 1, total: 3 }),
    );
    expect(html).toContain(translate('en', 'shipment.overviewDocumentCount', { count: 3 }));
    expect(html).not.toContain(translate('en', 'nav.transportations'));
    expect(html).not.toContain(translate('en', 'home.finance'));
  });

  it('shows empty states for an empty or omitted route', () => {
    for (const route of [[], undefined]) {
      const html = renderOverview(route);
      expect(html).toContain(translate('en', 'shipment.overviewNoRoute'));
      expect(html).toContain(translate('en', 'shipment.overviewNoDocuments'));
    }
  });

  it('omits booking counts when the route has no sea segments', () => {
    const html = renderOverview([{ id: 'air', type: 'air', air: {} }]);

    expect(html).toContain(translate('en', 'shipment.overviewRouteStages', { count: 1 }));
    expect(html).toContain(translate('en', 'shipment.overviewNoDocuments'));
    expect(html).not.toContain(
      translate('en', 'shipment.overviewBookings', { confirmed: 0, total: 0 }),
    );
  });
});
