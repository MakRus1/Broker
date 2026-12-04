import { describe, expect, it } from 'vitest';
import { validateRequest } from './requestValidation';

const contract = {
  id: '11111111-1111-4111-8111-111111111111',
  own_company_id: '22222222-2222-4222-8222-222222222222',
  counterparty_id: '33333333-3333-4333-8333-333333333333',
  number: null,
  contract_date: '2026-12-04',
  valid_until: null,
  currency: 'RUB',
  own_bank_account_id: null,
  counterparty_bank_account_id: null,
  payment_delay_days: null,
  note: null,
  archived: false,
  expected_revision: 0,
};

describe('проверка тела запроса по схеме из OpenAPI', () => {
  it('пропускает корректное тело и отбрасывает лишние поля черновика', () => {
    const result = validateRequest('/api/v1/contracts/save', { ...contract, revision: 0 });
    expect(result).toEqual({ ok: true, body: contract });
  });

  it('называет незаполненное обязательное поле по имени из контракта', () => {
    const result = validateRequest('/api/v1/contracts/save', {
      ...contract,
      contract_date: undefined,
    });
    expect(result).toEqual({
      ok: false,
      issues: [{ field: 'contract_date', message: 'Заполните обязательное поле' }],
    });
  });

  it('отклоняет несуществующую дату и пустую строку в обязательном поле', () => {
    const result = validateRequest('/api/v1/contracts/save', {
      ...contract,
      contract_date: '2026-02-30',
      own_company_id: '',
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toEqual(
      expect.arrayContaining([
        { field: 'contract_date', message: 'Некорректное значение' },
        { field: 'own_company_id', message: 'Заполните обязательное поле' },
      ]),
    );
  });
});
