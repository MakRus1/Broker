import { describe, expect, it } from 'vitest';
import type { HistoryChange } from '../../../shared/api/bff';
import { financialHistoryFormat } from './historyTypes';

const vatRate: HistoryChange = { field: 'vat_rate_basis_points', kind: 'number', scale: 2 };

describe('Ставка НДС в финансовой истории', () => {
  it('локализует ставки и сохраняет повреждённые значения на своих местах', () => {
    const values = ['oops', '0', '1250', '12.5', '\t ', '10000', '10001', '-1', '1e2', '1250\n'];

    expect(financialHistoryFormat(vatRate, values, 'ru')).toBe(
      'oops, 0%, 12,5%, 12.5, \t , 100%, 10001, -1, 1e2, 1250\n',
    );
    expect(financialHistoryFormat(vatRate, values, 'en')).toBe(
      'oops, 0%, 12.5%, 12.5, \t , 100%, 10001, -1, 1e2, 1250\n',
    );
  });

  it('сохраняет обработку пустого списка и формат других полей', () => {
    const priceMode: HistoryChange = { field: 'price_mode', kind: 'code' };
    const quantity: HistoryChange = { field: 'quantity_milli', kind: 'number', scale: 3 };

    expect(financialHistoryFormat(vatRate, [], 'ru')).toBeUndefined();
    expect(financialHistoryFormat(priceMode, ['gross'], 'en')).toBe('Incl. VAT');
    expect(financialHistoryFormat(quantity, ['1250'], 'ru')).toBeUndefined();
  });
});
