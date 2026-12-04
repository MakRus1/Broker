import { request } from './http';
import type { Session } from './session';
import type { ApiPath, Operations } from './generated/bff';

// Типы схем и ручек BFF генерируются из services/web_bff/docs/api (pnpm gen).
export type * from './generated/bff';
export type ApiRequest<P extends ApiPath> = Operations[P]['request'];
export type ApiResponse<P extends ApiPath> = Operations[P]['response'];

type Arguments<P extends ApiPath> =
  ApiRequest<P> extends undefined
    ? [body?: undefined, signal?: AbortSignal]
    : [body: ApiRequest<P>, signal?: AbortSignal];

/** Вызов ручки BFF: путь, тело и ответ проверяются по контракту. */
export function api<P extends ApiPath>(
  path: P,
  session: Session | undefined,
  ...[body, signal]: Arguments<P>
): Promise<ApiResponse<P>> {
  return request<ApiResponse<P>>(path, session, body, signal);
}
