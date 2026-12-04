import type { z } from 'zod';
import { interfaceText } from '../localization/interfaceText';
import type { ApiRequest } from './bff';
import { requestSchemas } from './generated/bffSchemas';

/** Ошибка поля тела запроса: путь поля через точку (`lines.0.price`) и текст для человека. */
export interface FieldIssue {
  field: string;
  message: string;
}

export type ValidatedPath = keyof typeof requestSchemas;

export type Validation<P extends ValidatedPath> =
  { ok: true; body: ApiRequest<P> } | { ok: false; issues: FieldIssue[] };

/**
 * Проверяет тело запроса по схеме из OpenAPI BFF. Черновик формы передаётся как есть:
 * пустые обязательные поля, лишние длины и форматы возвращаются ошибками полей,
 * а лишние поля черновика (например, revision) отбрасываются.
 */
export function validateRequest<P extends ValidatedPath>(
  path: P,
  candidate: unknown,
): Validation<P> {
  const result = requestSchemas[path].safeParse(candidate, { reportInput: true });
  // Схема и тип сгенерированы из одной спецификации: прошедшее проверку тело ей соответствует.
  if (result.success) return { ok: true, body: result.data as ApiRequest<P> };
  return { ok: false, issues: result.error.issues.map(fieldIssue) };
}

function fieldIssue(issue: z.core.$ZodIssue): FieldIssue {
  return { field: issue.path.map(String).join('.'), message: issueMessage(issue) };
}

function issueMessage(issue: z.core.$ZodIssue): string {
  // Пустая строка в поле, которое прошло проверку формы, — незаполненное обязательное поле.
  if (issue.input === '') return interfaceText('validation.required');
  switch (issue.code) {
    case 'invalid_type':
      return issue.input === undefined || issue.input === null
        ? interfaceText('validation.required')
        : interfaceText('validation.invalid');
    case 'too_small': {
      const min = Number(issue.minimum);
      if (issue.origin === 'string') return interfaceText('validation.tooShort', { min });
      if (issue.origin === 'array') return interfaceText('validation.tooFewItems', { min });
      return interfaceText('validation.tooSmall', { min });
    }
    case 'too_big': {
      const max = Number(issue.maximum);
      if (issue.origin === 'string') return interfaceText('validation.tooLong', { max });
      if (issue.origin === 'array') return interfaceText('validation.tooManyItems', { max });
      return interfaceText('validation.tooBig', { max });
    }
    default:
      return interfaceText('validation.invalid');
  }
}
