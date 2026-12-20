import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { Session } from '../../shared/api/session';
import type { Shipment } from '../../shared/api/bff';
import { isoDate } from '../../shared/dates/calendar';
import { ShipmentCard } from './ShipmentWorkspace';

const shipment: Shipment = {
  id: 'shipment',
  revision: 1,
  number: 'S-1',
  customer_id: 'client',
  shipment_date: isoDate('2026-12-01'),
  status: 'new',
  route_segments: [],
  delivery_city: 'Омск',
};
const noop = () => {};

function render(initial: Shipment | undefined, permissions: Session['permissions']) {
  const session = { actor: 'author', subject: 'author', organization_id: 'org', permissions };
  return renderToStaticMarkup(
    <ShipmentCard
      route={initial ? '/shipments/shipment' : '/shipments/new'}
      session={session as Session}
      customers={[]}
      initial={initial}
      names={{ customer_name: 'Заказчик' }}
      onError={noop}
      onTitle={noop}
      onCancel={noop}
      onCreated={noop}
      onSaved={noop}
      onUpdate={noop}
    />,
  );
}

it('сохраняет порядок ячеек поставки при просмотре и вводе', () => {
  const view = render(shipment, ['shipments.write']);
  const form = render(undefined, ['shipments.create']);
  const cells = (html: string) => html.match(/<div class="record-grid-field"[^>]*>/g);
  expect(cells(view)).toHaveLength(14);
  expect(cells(form)).toEqual(cells(view));
  expect(view).toContain('<dd>Заказчик</dd>');
  expect(view).toContain('<dd>Омск</dd>');
  expect(view).not.toContain('name="number"');
  expect(form).toContain('name="number"');
  expect(form).toContain('data-edit-tab="route"');
  expect(view).toContain('Редактировать поставку');
  expect(render(shipment, [])).not.toContain('Редактировать поставку');
});
