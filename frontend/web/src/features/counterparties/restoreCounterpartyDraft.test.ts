import { describe, expect, it } from 'vitest';
import { counterpartyDetails, restoreCounterpartyDraft } from './counterparties';

const fallback = {
  id: '11111111-1111-4111-8111-111111111111',
  baseRevision: 2,
  value: { ...counterpartyDetails(), name: 'Исходная компания' },
};

const draft = {
  ...fallback,
  baseRevision: 1,
  value: { ...counterpartyDetails(), name: 'Черновик компании' },
};

const firstContact = { name: 'Анна', position: 'Менеджер', email: '', phone: '' };
const secondContact = { name: 'Борис', position: '', email: '', phone: '', id: ' контакт-2 ' };

describe('Идентификаторы контактов в черновике контрагента', () => {
  it.each([null, 7, '', ' \t\n'])('возвращает исходный черновик при id %j', (id) => {
    const stored = { ...draft, value: { ...draft.value, contacts: [{ ...firstContact, id }] } };

    expect(restoreCounterpartyDraft(JSON.stringify(stored), fallback)).toBe(fallback);
  });

  it('возвращает исходный черновик при повреждённом id второго контакта', () => {
    const stored = {
      ...draft,
      value: { ...draft.value, contacts: [firstContact, { ...secondContact, id: 7 }] },
    };

    expect(restoreCounterpartyDraft(JSON.stringify(stored), fallback)).toBe(fallback);
  });

  it('восстанавливает контакты в исходном порядке из черновика без kpp и logist', () => {
    const contacts = [firstContact, secondContact];
    const stored = {
      ...draft,
      value: { ...draft.value, kpp: undefined, logist: undefined, contacts },
    };

    expect(restoreCounterpartyDraft(JSON.stringify(stored), fallback)).toEqual({
      ...draft,
      value: { ...draft.value, contacts },
    });
  });
});
