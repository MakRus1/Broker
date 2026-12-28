import { expect, it } from 'vitest';
import { fitRegistryWidths } from './registryColumnWidths';

it('returns a separate copy of the original widths for non-finite measurements', () => {
  for (const available of [NaN, Infinity, -Infinity]) {
    for (const widths of [[180, 240, 300], []]) {
      const original = [...widths];
      const result = fitRegistryWidths(widths, available);
      expect(result).toEqual(original);
      expect(result).not.toBe(widths);
      expect(widths).toEqual(original);
    }
  }
});

it('preserves proportional compression, the minimum, zero-size behavior, and the input', () => {
  const widths = [180, 240, 300];
  const original = [...widths];
  expect(fitRegistryWidths(widths, 540)).toEqual([150, 180, 210]);
  expect(fitRegistryWidths(widths, 300)).toEqual([120, 120, 120]);
  expect(fitRegistryWidths(widths, 300, 80)).toEqual([92.5, 100, 107.5]);
  const beforeMeasurement = fitRegistryWidths(widths, 0);
  expect(beforeMeasurement).toEqual(original);
  expect(beforeMeasurement).not.toBe(widths);
  expect(widths).toEqual(original);
});
