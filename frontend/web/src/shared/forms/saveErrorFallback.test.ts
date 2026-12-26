import { expect, it } from 'vitest';
import { ApiError } from '../api/http';
import { interfaceText } from '../localization/interfaceText';
import { saveErrorMessage } from './saveError';

it('uses the fallback for empty and whitespace-only error messages', () => {
  for (const message of ['', '   ', '\n', '\t', ' \n\t ']) {
    expect(saveErrorMessage(new Error(message), 'Fallback')).toBe('Fallback');
    expect(saveErrorMessage(new ApiError(400, message), 'Fallback')).toBe('Fallback');
  }
});

it('preserves meaningful messages and prioritizes revision conflict localization', () => {
  expect(saveErrorMessage(new Error(' Offline '), 'Fallback')).toBe(' Offline ');
  expect(saveErrorMessage(new ApiError(400, ' Failed '), 'Fallback')).toBe(' Failed ');
  expect(
    saveErrorMessage(new ApiError(409, ' \n\t ', undefined, 'revision_conflict'), 'Fallback'),
  ).toBe(interfaceText('validation.revisionConflict'));
  expect(saveErrorMessage(undefined, 'Fallback')).toBe('Fallback');
});
