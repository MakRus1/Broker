import { describe, expect, it, vi } from 'vitest';
import { findBankAccount } from './findBankAccount';

describe('findBankAccount: пустой идентификатор', () => {
  it('не обращается к спискам для пустого и пробельного идентификатора', () => {
    const readList = vi.fn(() => [{ id: '' }]);
    const lists = [[{ id: '' }]];
    Object.defineProperty(lists, 0, { get: readList });

    expect(findBankAccount(lists, '')).toBeUndefined();
    expect(findBankAccount(lists, ' \t\n')).toBeUndefined();
    expect(readList).not.toHaveBeenCalled();
  });

  it('не возвращает запись с пустым ключом', () => {
    expect(findBankAccount([[{ id: '' }]], '')).toBeUndefined();
  });

  it('сохраняет точное совпадение и выбирает первую запись', () => {
    const first = { id: ' target ' };
    const duplicate = { id: ' target ' };
    const readTail = vi.fn(() => duplicate);
    const accounts = [{ id: 'target' }, first, duplicate];
    Object.defineProperty(accounts, 2, { get: readTail });

    expect(findBankAccount([accounts], ' target ')).toBe(first);
    expect(readTail).not.toHaveBeenCalled();
    expect(findBankAccount([[{ id: 'target' }]], ' target ')).toBeUndefined();
  });
});
