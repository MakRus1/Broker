import { expect, it } from 'vitest';

const sources = import.meta.glob('../**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

it('у каждой колонки реестра есть фильтр или записана причина, почему его нет', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(50);
  const missing: string[] = [];
  for (const [path, source] of Object.entries(sources)) {
    if (path.endsWith('.test.tsx')) continue;
    const lines = source.split('\n');
    lines.forEach((line, index) => {
      if (/filterFields:\s*\[\s*\]/.test(line)) missing.push(`${path}:${index + 1}`);
      if (
        /filterFields:\s*false/.test(line) &&
        !/\/\/ Без фильтра колонки: \S/.test(lines[index - 1] ?? '')
      )
        missing.push(`${path}:${index + 1}`);
    });
  }
  expect(missing).toEqual([]);
});
