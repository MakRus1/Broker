import { expect, it } from 'vitest';
import { restoreSavedViews } from './savedViews';

function view(id: string, query: Record<string, unknown> = {}) {
  return { id, name: id, query, columns: [] };
}

const cyclic: Record<string, unknown> = {};
cyclic.self = cyclic;

it.each([
  ['цикл', cyclic],
  ['BigInt', { filter: { value: 1n } }],
] as const)(
  'пропускает только повреждённое представление (%s) и не занимает его id',
  (_, query) => {
    const before = view('before');
    const after = view('after');
    const valid = view('repeat', { sort: 'number' });
    expect(restoreSavedViews([before, view('repeat', query), after, valid])).toEqual([
      before,
      after,
      valid,
    ]);
  },
);

it('ограничивает вход первыми 20 записями даже при пропуске повреждённой', () => {
  const valid = Array.from({ length: 19 }, (_, i) => view(String(i)));
  expect(restoreSavedViews([view('bad', cyclic), ...valid, view('extra')])).toEqual(valid);
});

it('принимает 24000 символов и пропускает запись на один символ длиннее', () => {
  const exact = view('ok', { text: '' });
  exact.query.text = 'x'.repeat(24000 - JSON.stringify(exact).length);
  const over = view('no', { text: exact.query.text + 'x' });
  expect(restoreSavedViews([over, exact])).toEqual([exact]);
});
