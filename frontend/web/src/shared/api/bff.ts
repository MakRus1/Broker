import { request } from './http';
import type { Session } from './session';
import type { ApiPath, Operations } from './generated/bff';

// Типы схем и ручек BFF генерируются из services/web_bff/docs/api (pnpm gen).
export type * from './generated/bff';
export type ApiRequest<P extends ApiPath> = Operations[P]['request'];
export type ApiResponse<P extends ApiPath> = Operations[P]['response'];

// В JSON значение с toJSON() становится строкой: так передаются CalendarDate и подобные типы.
type Serializable<T> = T extends string
  ? T | { toJSON(): string }
  : T extends (infer U)[]
    ? Serializable<U>[]
    : T extends object
      ? { [K in keyof T]: Serializable<T[K]> }
      : T;

type Arguments<P extends ApiPath> =
  ApiRequest<P> extends undefined
    ? [body?: undefined, signal?: AbortSignal]
    : [body: Serializable<ApiRequest<P>>, signal?: AbortSignal];

/** Вызов ручки BFF: путь, тело и ответ проверяются по контракту. */
export function api<P extends ApiPath>(
  path: P,
  session: Session | undefined,
  ...[body, signal]: Arguments<P>
): Promise<ApiResponse<P>> {
  // Без signal вызываем с тремя аргументами, как раньше: на это опираются тесты с моком request.
  return signal === undefined
    ? request<ApiResponse<P>>(path, session, body)
    : request<ApiResponse<P>>(path, session, body, signal);
}
