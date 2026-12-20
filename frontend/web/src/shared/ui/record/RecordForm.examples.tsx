import { useRef, useState } from 'react';
import { useDraftRecovery } from '../../forms/useDraftRecovery';
import { interfaceText } from '../../localization/interfaceText';
import { RecordField } from './RecordGrid';
import { RecordForm, RecordFormSection, useRecordForm } from './RecordForm';

export const examples = ['Метка', 'Платёж', 'Банковский счёт'] as const;
export type ExampleMode = 'view' | 'edit' | 'create' | 'readonly';
const longName = 'Перевозка'.repeat(16);

export function RecordExample({
  kind,
  initial,
  width,
  domainError,
}: {
  kind: (typeof examples)[number];
  initial: ExampleMode;
  width: 600 | 601;
  domainError?: string;
}) {
  const embedded = kind === 'Банковский счёт';
  const canWrite = initial !== 'readonly';
  const [mode, setMode] = useState(initial === 'readonly' ? 'view' : initial);
  const [saved, setSaved] = useState({
    name: initial === 'create' ? '' : longName,
    rows: ['100', '200'],
  });
  const [draft, setDraft] = useState(saved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const storageKey = `example:${kind}:${width}:${initial}`;
  const recovery = useDraftRecovery({
    storageKey,
    revision: 1,
    dirty,
    enabled: canWrite && mode !== 'view',
    value: draft,
    onRestore(raw) {
      const value = raw as typeof draft;
      if (typeof value.name !== 'string' || !Array.isArray(value.rows)) throw new Error();
      setDraft(value);
    },
  });
  const first = useRef(true);
  const [issue, setIssue] = useState('');
  const distribution = kind === 'Платёж';
  const editor = useRecordForm({
    mode,
    canWrite,
    dirty,
    recovery,
    reset() {
      setIssue('');
      setDraft(saved);
    },
    onCancel: () => setMode('view'),
    async onSave() {
      if (distribution && draft.rows.some((row) => Number(row) <= 0)) {
        setIssue('Проверьте суммы распределения');
        return false;
      }
      setIssue('');
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (first.current) {
        first.current = false;
        throw new Error();
      }
      setSaved(draft);
      setMode('view');
      return true;
    },
    errorMessage: () => 'Тестовая ошибка. Повторите сохранение.',
  });
  const label = embedded ? 'Банк' : 'Название';
  const card = (
    <RecordForm
      editor={editor}
      embedded={embedded}
      domainError={domainError || issue}
      storageKey={storageKey}
      translate={interfaceText}
      heading={{
        kind,
        title: saved.name || kind,
        actions: (
          <button type="button" onClick={() => setMode('edit')}>
            Изменить
          </button>
        ),
      }}
    >
      <RecordFormSection editor={editor} title="Реквизиты">
        <RecordField label={label} value={saved.name}>
          <label>
            {label}
            <input
              name="name"
              required
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
        </RecordField>
        <RecordField label="Валюта" value="RUB" />
      </RecordFormSection>
      {distribution && (
        <RecordFormSection editor={editor} title="Распределение">
          {draft.rows.map((row, index) => (
            <RecordField key={index} label={`Счёт ${index + 1}`} value={saved.rows[index]}>
              <label>
                Счёт {index + 1}
                <input
                  name={`rows.${index}`}
                  required
                  value={row}
                  onChange={(event) => {
                    const rows = [...draft.rows];
                    rows[index] = event.target.value;
                    setDraft({ ...draft, rows });
                  }}
                />
              </label>
            </RecordField>
          ))}
        </RecordFormSection>
      )}
    </RecordForm>
  );
  return (
    <article style={{ width }}>
      {embedded ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            throw new Error('Внешняя форма не должна отправляться');
          }}
        >
          {card}
        </form>
      ) : (
        card
      )}
    </article>
  );
}
