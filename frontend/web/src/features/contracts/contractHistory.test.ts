import { describe, expect, it } from 'vitest';
import { historyValueText } from '../../shared/ui/record/HistoryChanges';
import { contractHistoryFields } from './ContractsPage';

describe('История договора', () => {
  it('подписывает все поля, которые сервер отдаёт в истории', () => {
    expect(Object.keys(contractHistoryFields)).toEqual([
      'number',
      'contract_date',
      'valid_until',
      'own_company_id',
      'own_bank_account_id',
      'counterparty_id',
      'counterparty_bank_account_id',
      'currency',
      'payment_delay_days',
      'note',
      'archived',
    ]);
  });
  it('показывает отсрочку числом и архив словами', () => {
    expect(historyValueText({ field: 'payment_delay_days', kind: 'number' }, ['30'], 'ru')).toBe(
      '30',
    );
    expect(historyValueText({ field: 'archived', kind: 'flag' }, ['true'], 'ru')).toBe('В архиве');
  });
});
