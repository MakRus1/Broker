import type { Rfq } from '../../../shared/api/bff';
import { expect, it } from 'vitest';
import { quotationRouteState } from './quotationRoute';

it('читает идентификатор один раз для трёх участков и не читает данные при пустом маршруте', () => {
  let inputReads = 0;
  let idReads = 0;
  const segment: Rfq['route_segment'] = {
    id: 'road',
    type: 'international_road',
    plan: { origin_name: 'A', destination_name: 'B' },
  };
  const input: Rfq['input'] = {
    id: 'rfq',
    inquiry_id: 'inquiry',
    get route_segment_id() {
      idReads += 1;
      return 'missing';
    },
    title: 'Road',
    responsible_subject: 'author',
    status: 'ready',
    quotes: [],
  };
  const rfq: Rfq = {
    revision: 1,
    inquiry_number: 'ENQ',
    route_segment: segment,
    get input() {
      inputReads += 1;
      return input;
    },
  };

  expect(quotationRouteState(rfq, [])).toBe('removed');
  expect(inputReads).toBe(0);
  expect(idReads).toBe(0);
  expect(
    quotationRouteState(rfq, [segment, { ...segment, id: 'second' }, { ...segment, id: 'third' }]),
  ).toBe('removed');
  expect(inputReads).toBe(1);
  expect(idReads).toBe(1);
});

it('выбирает первое совпадение и сравнивает снимки независимо от порядка ключей', () => {
  const segment: Rfq['route_segment'] = {
    id: 'road',
    type: 'international_road',
    plan: { origin_name: 'A', destination_name: 'B' },
  };
  const rfq: Rfq = {
    revision: 1,
    inquiry_number: 'ENQ',
    route_segment: segment,
    input: {
      id: 'rfq',
      inquiry_id: 'inquiry',
      route_segment_id: 'road',
      title: 'Road',
      responsible_subject: 'author',
      status: 'ready',
      quotes: [],
    },
  };
  const reordered: Rfq['route_segment'] = {
    type: 'international_road',
    plan: { destination_name: 'B', origin_name: 'A' },
    id: 'road',
  };
  const changed: Rfq['route_segment'] = {
    ...segment,
    plan: { origin_name: 'C', destination_name: 'B' },
  };

  expect(quotationRouteState(rfq, [reordered, changed])).toBe('current');
  expect(quotationRouteState(rfq, [changed, reordered])).toBe('changed');
});
