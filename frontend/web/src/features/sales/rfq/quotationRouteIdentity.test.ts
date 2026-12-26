import type { Rfq } from '../../../shared/api/bff';
import { expect, it } from 'vitest';
import { quotationRouteState } from './quotationRoute';

it('не читает вложенные данные при совпадении ссылки на участок', () => {
  let reads = 0;
  const segment: Rfq['route_segment'] = {
    id: 'road',
    type: 'international_road',
    get plan() {
      reads += 1;
      return { origin_name: 'A', destination_name: 'B' };
    },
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

  expect(quotationRouteState(rfq, [segment])).toBe('current');
  expect(reads).toBe(0);
});
