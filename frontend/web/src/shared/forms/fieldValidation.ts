import { scrollIntent } from '../ui/scrollIntent';
import { interfaceText } from '../localization/interfaceText';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ApiRequest } from '../api/bff';
import { validateRequest, type FieldIssue, type ValidatedPath } from '../api/requestValidation';

export type ValidationScope = HTMLFormElement | HTMLFieldSetElement;
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
/** Строка сводки ошибок; field — null, если ошибка схемы не нашла поле в форме. */
export interface ValidationIssue {
  field: Field | null;
  label: string;
  message: string;
}
const invalidFields = 'input:invalid, select:invalid, textarea:invalid';

export function useFieldValidation(reveal?: (field: Field) => void) {
  const summaryForm = useRef<ValidationScope | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);
  // Ошибки схемы без поля в форме: показываем их в сводке под именем поля из контракта.
  const [unplaced, setUnplaced] = useState<FieldIssue[]>([]);
  // Поля, которым ошибку поставила проверка по схеме; снимаем её при правке поля.
  const reported = useRef(new Set<Field>());
  function focusIssue(field: Field | null) {
    if (!field) return;
    reveal?.(field);
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      scrollIntent();
      field.scrollIntoView({ block: 'center' });
      field.focus({ preventScroll: true });
    });
  }
  function refreshIssues() {
    if (!summaryForm.current) return;
    const next = [
      ...Array.from(summaryForm.current.querySelectorAll<Field>(invalidFields)).map((field) => ({
        field: field as Field | null,
        label:
          field.getAttribute('aria-label') || field.labels?.[0]?.textContent?.trim() || field.name,
        message: field.validity.valueMissing
          ? interfaceText('validation.required')
          : field.validationMessage,
      })),
      ...unplaced.map((issue) => ({ field: null, label: issue.field, message: issue.message })),
    ];
    setIssues((old) =>
      old.length === next.length &&
      old.every(
        (issue, i) =>
          issue.field === next[i].field &&
          issue.label === next[i].label &&
          issue.message === next[i].message,
      )
        ? old
        : next,
    );
  }
  useEffect(refreshIssues);
  const frame = useRef<number | undefined>(undefined);
  const [attempted, setAttempted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  useEffect(
    () => () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    },
    [],
  );
  function update(input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement) {
    const message = input.validity.valid
      ? ''
      : input.validity.valueMissing
        ? interfaceText('validation.required')
        : input.validationMessage;
    if (input.name) setErrors((old) => ({ ...old, [input.name]: message }));
  }
  function onInvalid(event: FormEvent<ValidationScope>) {
    event.preventDefault();
    setAttempted(true);
    const input = event.target as HTMLInputElement;
    update(input);
    const form = event.currentTarget;
    summaryForm.current = form;
    const first = form.querySelector<Field>(invalidFields);
    if (first === event.target) focusIssue(first);
  }
  function onInput(event: FormEvent<ValidationScope>) {
    const field = event.target as Field;
    if (reported.current.delete(field)) field.setCustomValidity('');
    if (!attempted) return;
    update(field);
    refreshIssues();
  }
  /**
   * Проверяет тело запроса по схеме из OpenAPI. Ошибки ставятся на поля формы по имени
   * (атрибут name совпадает с путём поля в запросе) и попадают в общую сводку.
   * Возвращает проверенное тело или undefined, если есть ошибки.
   */
  function check<P extends ValidatedPath>(
    form: ValidationScope,
    path: P,
    candidate: unknown,
  ): ApiRequest<P> | undefined {
    for (const field of reported.current) field.setCustomValidity('');
    reported.current.clear();
    const result = validateRequest(path, candidate);
    if (result.ok) {
      setUnplaced([]);
      return result.body;
    }
    const rest: FieldIssue[] = [];
    const messages: Record<string, string> = Object.create(null);
    let first: Field | undefined;
    for (const issue of result.issues) {
      const field = form.elements.namedItem(issue.field);
      if (
        field instanceof HTMLInputElement ||
        field instanceof HTMLTextAreaElement ||
        field instanceof HTMLSelectElement
      ) {
        field.setCustomValidity(issue.message);
        reported.current.add(field);
        first ??= field;
        messages[issue.field] = issue.message;
      } else rest.push(issue);
    }
    if (first) setErrors((old) => ({ ...old, ...messages }));
    summaryForm.current = form;
    setAttempted(true);
    setUnplaced(rest);
    if (first) focusIssue(first);
    return undefined;
  }
  function reset() {
    if (frame.current !== undefined) cancelAnimationFrame(frame.current);
    for (const field of reported.current) field.setCustomValidity('');
    reported.current.clear();
    summaryForm.current = null;
    setUnplaced([]);
    setIssues([]);
    setAttempted(false);
    setErrors({});
  }
  return {
    issues,
    focusIssue,
    attempted,
    errors,
    onInvalid,
    onInput,
    check,
    reset,
  };
}
