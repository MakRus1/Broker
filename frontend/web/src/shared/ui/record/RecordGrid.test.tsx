import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { RecordField, RecordGrid } from './RecordGrid';
import { exitRecordEdit } from './recordExit';

it('сохраняет ячейки, пустые и неизменяемые значения при смене режима', () => {
  const render = (editing: boolean) =>
    renderToStaticMarkup(
      <RecordGrid editing={editing} columns={3}>
        <RecordField label="Город" value="" span={2}>
          <input defaultValue="Омск" />
        </RecordField>
        <RecordField label="Код" value={0} />
      </RecordGrid>,
    );
  const view = render(false);
  const edit = render(true);
  expect(view).toContain('<dd>—</dd>');
  expect(view).not.toContain('<input');
  expect(edit).toContain('Омск');
  for (const html of [view, edit]) {
    expect(html).toContain('data-columns="3"');
    expect(html).toContain('data-span="2"');
    expect(html).toContain('<dd>0</dd>');
    expect(html.match(/record-grid-field/g)).toHaveLength(2);
  }
});

it.each([false, true])('отмена с переходом на вкладку %s ждёт подтверждения', (switchTab) => {
  const events: string[] = [];
  const confirmDiscard = vi.fn((_dirty: boolean, _action: () => void) => {});
  const edit = {
    busy: false,
    dirty: true,
    confirmDiscard,
    discard: () => events.push('черновик'),
    reset: () => events.push('форма'),
  };
  exitRecordEdit(edit, switchTab ? () => events.push('вкладка') : undefined);
  expect(confirmDiscard).toHaveBeenCalledWith(true, expect.any(Function));
  expect(events).toEqual([]);
  confirmDiscard.mock.calls[0][1]();
  expect(events).toEqual(switchTab ? ['черновик', 'форма', 'вкладка'] : ['черновик', 'форма']);
});

it('не сбрасывает форму и не переключает вкладку при сохранении', () => {
  const action = vi.fn();
  const edit = { busy: true, dirty: false, confirmDiscard: action, discard: action, reset: action };
  exitRecordEdit(edit, action);
  expect(action).not.toHaveBeenCalled();
});
