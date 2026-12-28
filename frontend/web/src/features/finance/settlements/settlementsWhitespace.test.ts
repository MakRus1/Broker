import { describe, expect, it } from 'vitest';
import { settlementScope } from './settlements';
import type { SettlementView } from './settlements';

const views: SettlementView[] = ['outgoing', 'incoming', 'receipt', 'disbursement'];

describe('пробельные фильтры взаиморасчётов', () => {
  it('исключает пустые и пробельные необязательные значения для всех видов документов', () => {
    for (const view of views) {
      for (const value of ['', ' \t\n', '\u00a0']) {
        const filters = { own_company_id: value, contract_id: value, currency: value };
        expect(settlementScope('party', filters, view, true).filters).toEqual([
          { field: 'counterparty_id', values: ['party'] },
          { field: 'archived', values: ['false'] },
          ...(view === 'outgoing' || view === 'incoming'
            ? [
                { field: 'payment_status', values: ['unpaid', 'partial'] },
                { field: 'overdue', values: ['true'] },
              ]
            : [{ field: 'has_unallocated', values: ['true'] }]),
        ]);
        expect(filters).toEqual({ own_company_id: value, contract_id: value, currency: value });
      }
    }
  });

  it('сохраняет непустые значения и порядок с учётом вида документа', () => {
    for (const view of views) {
      const filters = {
        own_company_id: ' own ',
        contract_id: '\u00a0contract ',
        currency: ' USD ',
      };
      expect(settlementScope(' party ', filters, view, true).filters).toEqual([
        { field: 'counterparty_id', values: [' party '] },
        { field: 'archived', values: ['false'] },
        { field: 'own_company_id', values: [' own '] },
        { field: 'currency', values: [' USD '] },
        ...(view === 'outgoing' || view === 'incoming'
          ? [
              { field: 'payment_status', values: ['unpaid', 'partial'] },
              { field: 'contract_id', values: ['\u00a0contract '] },
              { field: 'overdue', values: ['true'] },
            ]
          : [{ field: 'has_unallocated', values: ['true'] }]),
      ]);
      expect(filters).toEqual({
        own_company_id: ' own ',
        contract_id: '\u00a0contract ',
        currency: ' USD ',
      });
    }
  });
});
