import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { useFieldValidation, type ValidationScope } from '../../forms/fieldValidation';
import type { useDraftRecovery } from '../../forms/useDraftRecovery';
import type { interfaceText } from '../../localization/interfaceText';
import { useDiscardConfirmation } from '../Dialog';
import { DraftRecovery } from './DraftRecovery';
import { RecordGrid } from './RecordGrid';
import { RecordActions, RecordHeading, RecordSection } from './RecordLayout';
import { RecordPage } from './RecordPage';
import { exitRecordEdit } from './recordExit';

type Validation = ReturnType<typeof useFieldValidation>;
type Options = {
  mode: 'create' | 'view' | 'edit';
  canWrite: boolean;
  dirty: boolean;
  recovery: ReturnType<typeof useDraftRecovery>;
  reset: () => void;
  onCancel: () => void;
  onSave: (scope: ValidationScope, validation: Validation) => Promise<boolean>;
  errorMessage: (error: unknown) => string;
  reveal?: Parameters<typeof useFieldValidation>[0];
};

// Блокировка действует сразу, в том числе до следующего рендера React.
export async function saveRecord(
  lock: { current: boolean },
  save: () => Promise<boolean>,
  saved: () => void,
  failure: (error: unknown) => void,
) {
  if (lock.current) return;
  lock.current = true;
  try {
    if (await save()) saved();
  } catch (error) {
    failure(error);
  } finally {
    lock.current = false;
  }
}

export function useRecordForm(options: Options) {
  const { mode, canWrite, recovery, onSave, errorMessage, reset, onCancel } = options;
  const editing = mode !== 'view' && canWrite;
  const dirty = editing && options.dirty;
  const validation = useFieldValidation(options.reveal);
  const { confirmDiscard, confirmation } = useDiscardConfirmation();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const blocked = busy || !!recovery.candidate;

  useEffect(() => {
    if (!dirty && !busy) return;
    function leave(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = '';
    }
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty, busy]);

  function exit(after = onCancel) {
    exitRecordEdit(
      {
        busy: lock.current,
        dirty: dirty || !!recovery.candidate,
        confirmDiscard,
        discard: recovery.discard,
        reset() {
          validation.reset();
          setError('');
          reset();
        },
      },
      after,
    );
  }

  async function submit(scope: ValidationScope) {
    if (!editing || blocked || lock.current) return;
    setError('');
    await saveRecord(
      lock,
      () => {
        setBusy(true);
        return onSave(scope, validation);
      },
      () => {
        validation.reset();
        recovery.markSaved();
      },
      (reason) => setError(errorMessage(reason)),
    );
    setBusy(false);
  }

  return {
    mode,
    editing,
    canWrite,
    dirty,
    busy,
    blocked,
    error,
    recovery,
    validation,
    confirmation,
    submit,
    exit,
  };
}

type Editor = ReturnType<typeof useRecordForm>;

export function RecordFormSection({
  editor,
  columns,
  children,
  ...section
}: ComponentProps<typeof RecordSection> & {
  editor: Editor;
  columns?: 2 | 3;
}) {
  return (
    <RecordSection {...section}>
      <RecordGrid editing={editor.editing} columns={columns}>
        {children}
      </RecordGrid>
    </RecordSection>
  );
}

export function RecordForm({
  editor,
  heading,
  translate,
  embedded = false,
  storageKey,
  saveLabel,
  domainError,
  className = '',
  children,
}: {
  editor: Editor;
  heading: Omit<ComponentProps<typeof RecordHeading>, 'mode'>;
  translate: typeof interfaceText;
  embedded?: boolean;
  storageKey?: string;
  saveLabel?: string;
  domainError?: string;
  className?: string;
  children: ReactNode;
}) {
  const { mode, editing, busy, dirty, blocked, validation, recovery } = editor;
  const fields = useRef<HTMLFieldSetElement>(null);
  const modeKey = mode === 'create' ? 'record.creating' : 'record.editing';
  const modeLabel = editing ? translate(modeKey) : '';
  const persisted = recovery.persisted && !recovery.failed;
  const attributes = {
    className: 'record-editor-form document-editor',
    'data-recovery-key': editing ? storageKey : undefined,
    'data-dirty': dirty,
    'data-busy': busy,
    'data-validation-attempted': validation.attempted,
  };
  function submitEmbedded() {
    const scope = fields.current;
    if (!scope || !editing || blocked) return;
    type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    const controls = scope.querySelectorAll<Control>('input, select, textarea');
    for (const control of controls) {
      if (!control.checkValidity()) return;
    }
    void editor.submit(scope);
  }
  const body = (
    <>
      {editing && <DraftRecovery recovery={recovery} />}
      <fieldset
        ref={fields}
        className="draft-recovery-fields"
        disabled={editing && blocked}
        onInvalid={(event) => {
          event.stopPropagation();
          validation.onInvalid(event);
        }}
        onInput={(event) => {
          if (embedded) event.stopPropagation();
          validation.onInput(event);
        }}
        onKeyDown={(event) => {
          if (
            embedded &&
            !event.defaultPrevented &&
            event.key === 'Enter' &&
            event.target instanceof HTMLInputElement &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            submitEmbedded();
          }
        }}
      >
        {children}
      </fieldset>
      {editing && (
        <RecordActions
          error={editor.error || domainError}
          issues={validation.issues}
          onIssueClick={validation.focusIssue}
          status={dirty ? translate(persisted ? 'draft.local' : 'shipment.unsaved') : modeLabel}
        >
          <button type="button" disabled={busy} onClick={() => editor.exit()}>
            {translate('action.cancel')}
          </button>
          <button
            className="primary"
            type={embedded ? 'button' : 'submit'}
            disabled={blocked}
            onClick={embedded ? submitEmbedded : undefined}
          >
            {busy ? translate('shipment.saving') : (saveLabel ?? translate('action.save'))}
          </button>
        </RecordActions>
      )}
    </>
  );
  return (
    <RecordPage className={`record-stable-actions ${className}`}>
      <RecordHeading
        {...heading}
        mode={modeLabel}
        actions={editor.canWrite && !editing ? heading.actions : undefined}
      />
      {editor.confirmation}
      {embedded ? (
        <div {...attributes}>{body}</div>
      ) : (
        <form
          {...attributes}
          onSubmit={(event) => {
            event.preventDefault();
            void editor.submit(event.currentTarget);
          }}
        >
          {body}
        </form>
      )}
    </RecordPage>
  );
}
