import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import * as bff from '../../../shared/api/bff';
import * as drafts from '../../../shared/forms/useDraftRecovery';
import * as dialogs from '../../../shared/ui/Dialog';
import * as forms from '../../../shared/ui/record/RecordForm';
import type { FinancialLabel } from '../../../shared/api/bff';
import type { Session } from '../../../shared/api/session';
import { FinancialLabelForm, FinancialLabelsPage } from './FinancialLabelsPage';

const label: FinancialLabel = {
  id: 'a1bbcab2-47a3-4ba2-8328-532a576a3080',
  name: 'Перевозка'.repeat(16),
  direction: 'both',
  currency: 'RUB',
  unit: 'day',
  vat_mode: 'rate',
  vat_rate_basis_points: 1750,
  archived: true,
  note: 'Примечание'.repeat(32),
  revision: 1,
};
const session: Session = {
  actor: 'test',
  subject: 'test',
  display_name: 'Тест',
  organization_id: 'test',
  csrf_token: '',
  permissions: ['finance.read_financial_labels', 'finance.write_financial_labels'],
};
const props = { session, onSaved: vi.fn(), onError: vi.fn(), onCancel: vi.fn() };
const route = `/financial-labels/${label.id}`;

it.each([true, false])('просмотр метки с правом записи %s', (write) => {
  const permissions = session.permissions.slice(0, write ? 2 : 1);
  const html = renderToStaticMarkup(
    <FinancialLabelForm
      {...props}
      route={route}
      value={label}
      session={{ ...session, permissions }}
    />,
  );
  expect(html).toContain(label.name);
  expect(html).toContain(label.note);
  expect(html).toContain('17,5%');
  expect(html).not.toContain('<input');
  expect(html.includes(`#${route}/edit`)).toBe(write);
});

it.each([true, false])('общая форма при создании=%s', (create) => {
  const html = renderToStaticMarkup(
    <FinancialLabelForm
      {...props}
      route={create ? '/financial-labels/new' : route + '/edit'}
      value={create ? undefined : label}
    />,
  );
  expect(html.match(/<form\b/g)).toHaveLength(1);
  expect(html.match(/class="record-grid"/g)).toHaveLength(2);
  expect(html).toContain('name="name"');
  expect(html).toContain('name="note"');
  expect(html).toContain('type="checkbox"');
  expect(html).toContain('type="submit"');
  expect(html).toContain(`financial-label:${create ? 'new' : label.id}`);
  if (!create) {
    expect(html).toContain('value="17,5"');
    expect(html).toContain('checked=""');
  }
});

it.each([true, false])('запрещает прямую правку при праве чтения %s без записи', (read) => {
  const html = renderToStaticMarkup(
    <FinancialLabelsPage
      {...props}
      active
      onTitle={vi.fn()}
      route={route + '/edit'}
      session={{ ...session, permissions: read ? ['finance.read_financial_labels'] : [] }}
    />,
  );
  expect(html).not.toContain('<form');
  expect(html).not.toContain(label.name);
});

it('не дублирует запрос и повторяет сохранение с исходной редакцией и ставкой', async () => {
  const hook = vi.spyOn(forms, 'useRecordForm');
  const save = vi.spyOn(bff, 'api');
  const error = new Error('Сбой');
  const saved = { ...label, revision: 2 };
  try {
    save.mockRejectedValueOnce(error).mockResolvedValueOnce({ label: saved });
    renderToStaticMarkup(<FinancialLabelForm {...props} route={route + '/edit'} value={label} />);
    const editor = hook.mock.results[0].value as ReturnType<typeof forms.useRecordForm>;
    const scope = {} as HTMLFormElement;
    await Promise.all([editor.submit(scope), editor.submit(scope)]);
    expect(save).toHaveBeenCalledOnce();
    expect(props.onError).toHaveBeenCalledWith(error);
    expect(props.onSaved).not.toHaveBeenCalled();
    await editor.submit(scope);
    expect(save).toHaveBeenCalledTimes(2);
    const { revision, ...fields } = label;
    expect(save.mock.calls[0]).toEqual(save.mock.calls[1]);
    expect(save).toHaveBeenLastCalledWith('/api/v1/financial-labels/save', session, {
      ...fields,
      vat_rate_basis_points: 1750,
      expected_revision: revision,
    });
    expect(props.onSaved).toHaveBeenCalledWith(saved);
  } finally {
    vi.restoreAllMocks();
  }
});

it.each([true, false])('подтверждает отказ от черновика, устаревший=%s', async (stale) => {
  const hook = vi.spyOn(forms, 'useRecordForm');
  const discard = vi.fn();
  const confirmDiscard = vi.fn((_dirty: boolean, _after: () => void) => {});
  vi.spyOn(dialogs, 'useDiscardConfirmation').mockReturnValue({
    confirmDiscard,
    confirmClose: vi.fn(),
    confirmation: null,
  });
  vi.spyOn(drafts, 'useDraftRecovery').mockReturnValue({
    candidate: { version: 1, savedAt: Date.now(), revision: stale ? 0 : 1, value: label },
    stale,
    discard,
    restore: vi.fn(),
    markSaved: vi.fn(),
    persisted: false,
    failed: false,
    saved: false,
  });
  const save = vi.spyOn(bff, 'api');
  const onCancel = vi.fn();
  try {
    const html = renderToStaticMarkup(
      <FinancialLabelForm {...props} route={route + '/edit'} value={label} onCancel={onCancel} />,
    );
    const editor = hook.mock.results[0].value as ReturnType<typeof forms.useRecordForm>;
    expect(html).toContain('draft-recovery-actions');
    expect(html.includes('Восстановить')).toBe(!stale);
    expect(editor.blocked).toBe(true);
    await editor.submit({} as HTMLFormElement);
    expect(save).not.toHaveBeenCalled();
    editor.exit();
    expect(confirmDiscard).toHaveBeenCalledWith(true, expect.any(Function));
    expect(discard).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    confirmDiscard.mock.calls[0][1]();
    expect(discard).toHaveBeenCalledOnce();
    expect(onCancel).toHaveBeenCalledOnce();
  } finally {
    vi.restoreAllMocks();
  }
});

it('не отправляет запрос при ошибке проверки формы', async () => {
  const hook = vi.spyOn(forms, 'useRecordForm');
  const save = vi.spyOn(bff, 'api');
  try {
    renderToStaticMarkup(<FinancialLabelForm {...props} route="/financial-labels/new" />);
    const editor = hook.mock.results[0].value as ReturnType<typeof forms.useRecordForm>;
    const check = vi.spyOn(editor.validation, 'check').mockReturnValue(undefined);
    await editor.submit({} as HTMLFormElement);
    expect(check).toHaveBeenCalledWith(
      expect.anything(),
      '/api/v1/financial-labels/save',
      expect.objectContaining({ name: '', expected_revision: 0, vat_rate_basis_points: null }),
    );
    expect(save).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
