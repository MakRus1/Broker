import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { saveRecord } from './RecordForm';
import { examples, RecordExample } from './RecordForm.examples';

it.each([600, 601] as const)('единая разметка при ширине %i', (width) => {
  for (const kind of examples) {
    for (const initial of ['view', 'edit', 'create', 'readonly'] as const) {
      const html = renderToStaticMarkup(
        <RecordExample kind={kind} initial={initial} width={width} />,
      );
      expect(html.match(/<form\b/g)).toHaveLength(1);
      expect(html).toContain(`width:${width}px`);
      expect(html.match(/class="record-grid"/g)).toHaveLength(kind === 'Платёж' ? 2 : 1);
      if (initial !== 'create') expect(html).toContain('Перевозка'.repeat(16));
      if (initial === 'edit' || initial === 'create') {
        expect(html).toContain('name="name"');
        expect(html.includes('type="submit"')).toBe(kind !== 'Банковский счёт');
      } else {
        expect(html).not.toContain('<input');
        expect(html.includes('Изменить')).toBe(initial === 'view');
      }
    }
  }
});

it('не отправляет второй запрос и допускает повтор после ошибки или проверки', async () => {
  const lock = { current: false };
  const saved = vi.fn();
  const failed = vi.fn();
  const save = vi.fn<() => Promise<boolean>>();
  save.mockRejectedValueOnce('сбой').mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const submit = () => saveRecord(lock, save, saved, failed);
  await Promise.all([submit(), submit()]);
  expect(save).toHaveBeenCalledTimes(1);
  expect(failed).toHaveBeenCalledWith('сбой');
  await submit();
  expect(saved).not.toHaveBeenCalled();
  await submit();
  expect(saved).toHaveBeenCalledTimes(1);
});

it('показывает ошибку раздела вместе со строками распределения', () => {
  const html = renderToStaticMarkup(
    <RecordExample kind="Платёж" initial="edit" width={601} domainError="Проверьте суммы" />,
  );
  expect(html).toContain('role="alert"');
  expect(html).toContain('Проверьте суммы');
  expect(html).toContain('name="rows.0"');
  expect(html).toContain('name="rows.1"');
});
