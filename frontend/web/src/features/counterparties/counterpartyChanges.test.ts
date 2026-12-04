import type { HistoryChange } from '../../shared/api/bff';
import { describe, expect, it } from 'vitest';
import { historyValueText } from '../../shared/ui/record/HistoryChanges';
import { counterpartyHistoryFormat } from './counterpartyChanges';

const text = (change: HistoryChange, values?: string[], locale: 'ru' | 'en' = 'ru') =>
  historyValueText(change, values, locale, counterpartyHistoryFormat);

describe('История контрагентов', () => {
  it('показывает роли и контакты без JSON и технических значений', () => {
    const roles: HistoryChange = { field: 'roles', kind: 'set' };
    expect(text(roles, ['carrier', 'customer'])).toBe('Перевозчик, Клиент');
    expect(text(roles, [])).toBe('Не назначены');
    const contacts: HistoryChange = { field: 'contacts', kind: 'list' };
    expect(text(contacts, ['Анна · anna@example.test'])).toBe('Анна · anna@example.test');
    expect(text(contacts, [])).toBe('Нет контактов');
  });
  it('различает неизвестное состояние «до» и незаполненное поле', () => {
    const legal: HistoryChange = { field: 'legal_name', kind: 'text' };
    expect(text(legal, undefined)).toBe('—');
    expect(text(legal, [])).toBe('Не указано');
  });
  it('переводит флаги, но не сохранённые значения', () => {
    expect(text({ field: 'archived', kind: 'flag' }, ['true'], 'en')).toBe('Archived');
    expect(text({ field: 'name', kind: 'text' }, ['Новое имя'], 'en')).toBe('Новое имя');
  });
});
