import type { HistoryChange } from '../../shared/api/bff';
import { describe, expect, it } from 'vitest';
import { translate } from '../../../../shared/i18n/catalog';
import { historyValueText } from '../../shared/ui/record/HistoryChanges';
import { interactionHistoryFields, interactionHistoryFormat } from './SalesInteractions';
import {
  historySubjectName,
  proposalHistoryFields,
  proposalHistoryFormat,
  rfqHistoryFields,
  rfqHistoryFormat,
  salesHistoryFields,
} from './SalesHistory';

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
    // Поля предложения и строк (input.note общее), запроса ставок и котировок.
    expect(Object.keys(proposalHistoryFields)).toHaveLength(13);
    expect(Object.keys(rfqHistoryFields)).toHaveLength(10);
  });
  it('подписывает статусы предложения и запроса ставок, строки — по названию', () => {
    const proposal: HistoryChange = { field: 'status', kind: 'code' };
    expect(historyValueText(proposal, ['offered'], 'ru', proposalHistoryFormat)).toBe(
      translate('ru', 'proposal.status.offered'),
    );
    const rfq: HistoryChange = { field: 'input.status', kind: 'code' };
    expect(historyValueText(rfq, ['ready'], 'ru', rfqHistoryFormat)).toBe(
      translate('ru', 'rfq.status.ready'),
    );
    const removed: HistoryChange = {
      field: 'label_name',
      kind: 'text',
      before: ['Фрахт'],
      after: [],
      subject: { entity: 'proposal_line', id: 'line' },
    };
    expect(historySubjectName('line', [removed], 'label_name')).toBe('Фрахт');
    expect(historySubjectName('other', [removed], 'label_name', 'Сбор')).toBe('Сбор');
  });
});
