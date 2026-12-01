import { describe, expect, it } from 'vitest';
import { shipmentHistoryFields } from './shipmentHistory';

describe('История поставки', () => {
  it('подписывает поля поставки и плановых позиций, которые отдаёт сервер', () => {
    expect(Object.keys(shipmentHistoryFields)).toHaveLength(14 + 3);
  });
});
