import { expect, it, vi } from 'vitest';
import { claimGuideNotice } from './guideNotice';

it.each([
  [false, 'view'],
  [true, 'edit'],
] as const)('stops reading saved modes after finding the current mode', (editing, mode) => {
  const modes: unknown[] = [mode, 'other'];
  const tail = vi.fn(() => 'edit');
  Object.defineProperty(modes, 1, { get: tail });
  const read = vi.fn(() => modes);
  const set = vi.fn();

  expect(claimGuideNotice({ read, set }, 'author', editing)).toBe(false);
  expect(tail).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledTimes(1);
  expect(set).not.toHaveBeenCalled();
});
