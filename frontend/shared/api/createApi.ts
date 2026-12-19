type Operation = { request: unknown; response: unknown };

type Arguments<Body> = [Body] extends [undefined]
  ? [body?: undefined, signal?: AbortSignal]
  : [body: Body, signal?: AbortSignal];

/** Контракт задаёт путь, тело и ответ. HTTP и сессию обрабатывает клиент приложения. */
export function createApi<Operations extends Record<keyof Operations, Operation>, Session>(
  request: <T>(path: string, session: Session, body?: unknown, signal?: AbortSignal) => Promise<T>,
) {
  return function api<P extends keyof Operations & string>(
    path: P,
    session: Session,
    ...[body, signal]: Arguments<Operations[P]['request']>
  ): Promise<Operations[P]['response']> {
    return request<Operations[P]['response']>(path, session, body, signal);
  };
}
