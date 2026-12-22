import { describe, expect, it, vi } from 'vitest';
import { findBankAccount } from './findBankAccount';

describe('findBankAccount', () => {
  it('returns the first match without reading later account entries', () => {
    const match = { id: 'target' };
    const duplicate = { id: 'target' };
    const readSameOwnerTail = vi.fn(() => duplicate);
    const readLaterOwner = vi.fn(() => duplicate);
    const matchingOwner = [{ id: 'other' }, match, duplicate];
    const laterOwner = [duplicate];
    Object.defineProperty(matchingOwner, 2, { get: readSameOwnerTail });
    Object.defineProperty(laterOwner, 0, { get: readLaterOwner });

    expect(findBankAccount([[], matchingOwner, laterOwner], 'target')).toBe(match);
    expect(readSameOwnerTail).not.toHaveBeenCalled();
    expect(readLaterOwner).not.toHaveBeenCalled();
  });

  it('continues past empty and nonmatching lists and returns undefined for a missing ID', () => {
    const match = { id: 'target' };
    const lists = [[{ id: 'other' }], [], [match]];

    expect(findBankAccount(lists, 'target')).toBe(match);
    expect(findBankAccount(lists, 'missing')).toBeUndefined();
  });
});
