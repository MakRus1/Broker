import { invalidateRegistryData, isDataMutation } from './dataInvalidation';
import { interfaceText } from '../localization/interfaceText';
import type { Session } from './session';
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public traceId?: string,
    public code?: string,
  ) {
    super(message);
  }
}
export async function request<T>(
  path: string,
  session?: Session,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    headers:
      body === undefined
        ? {}
        : {
            'Content-Type': 'application/json',
            'X-CSRF-Token': session?.csrf_token ?? '',
          },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });
  const value = await response.json().catch(() => null);
  // Даже при 201 тело может оборваться после записи команды на сервере.
  if (!response.ok || value === null) {
    const message = value?.message;
    throw new ApiError(
      response.status,
      typeof message === 'string' && message.trim() ? message : interfaceText('errors.request'),
      response.headers.get('X-Trace-Id') ?? undefined,
      typeof value?.error === 'string' ? value.error : undefined,
    );
  }
  if (isDataMutation(path)) invalidateRegistryData();
  return value as T;
}
