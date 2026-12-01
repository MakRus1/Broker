import { describe, expect, it } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import { historyValueText, type HistoryChange } from '../../shared/ui/record/HistoryChanges';
import { interactionHistoryFields, interactionHistoryFormat } from './SalesInteractions';
import { salesHistoryFields } from './SalesHistory';

describe('История продаж', () => {
  it('показывает вид контакта, статус и даты подписями', () => {
    const kind: HistoryChange = { field: 'kind', kind: 'code' };
    expect(historyValueText(kind, ['meeting'], 'ru', interactionHistoryFormat)).toBe(
      translate('ru', 'sales.interaction.meeting'),
    );
    const status: HistoryChange = { field: 'status', kind: 'code' };
    expect(historyValueText(status, ['agreed'], 'ru')).toBe(translate('ru', 'sales.status.agreed'));
    const date: HistoryChange = { field: 'contact_date', kind: 'date' };
    expect(historyValueText(date, ['2026-11-08'], 'ru', interactionHistoryFormat)).not.toBe(
      '2026-11-08',
    );
  });
  it('подписывает все поля, которые сервер отдаёт в истории', () => {
    expect(Object.keys(salesHistoryFields.cards)).toHaveLength(7);
    expect(Object.keys(salesHistoryFields.inquiries)).toHaveLength(16);
    expect(Object.keys(interactionHistoryFields)).toHaveLength(5);
  });
});
