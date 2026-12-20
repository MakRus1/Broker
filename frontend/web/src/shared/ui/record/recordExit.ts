type RecordExit = {
  busy: boolean;
  dirty: boolean;
  confirmDiscard: (dirty: boolean, discard: () => void) => void;
  discard: () => void;
  reset: () => void;
};

/** Отмена и переход с карточки завершают редактирование одинаково. */
export function exitRecordEdit(edit: RecordExit, after?: () => void) {
  if (edit.busy) return;
  edit.confirmDiscard(edit.dirty, () => {
    edit.discard();
    edit.reset();
    after?.();
  });
}
