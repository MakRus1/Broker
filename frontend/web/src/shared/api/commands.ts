import { request, ApiError } from './http';
import type { Session } from './session';

function fingerprintFor(path: string, body: object) {
  const {
    expected_revision: _revision,
    expected_plan_revision: _planRevision,
    ...intent
  } = body as Record<string, unknown>;
  return path + JSON.stringify(intent);
}

function newCommand(body: object) {
  return { ...body, idempotency_key: crypto.randomUUID() };
}

// Сохраняем JSON отправленной команды без ссылок на изменяемые данные формы.
export class Commands {
  private pending = new Map<string, string>();

  send<T>(path: string, session: Session, body: object): Promise<T> {
    const fingerprint = fingerprintFor(path, body);
    const snapshot = this.pending.get(fingerprint) ?? JSON.stringify(newCommand(body));
    return this.execute<T>(path, session, fingerprint, snapshot);
  }

  prepareChecked<T>(
    path: string,
    session: Session,
    body: object,
    check: (candidate: object) => object | undefined,
  ) {
    const fingerprint = fingerprintFor(path, body);
    const pending = this.pending.get(fingerprint);
    const candidate = pending === undefined ? newCommand(body) : JSON.parse(pending);
    const checked = check(candidate);
    if (!checked) return undefined;
    const snapshot = pending ?? JSON.stringify(checked);
    return () => this.execute<T>(path, session, fingerprint, snapshot);
  }

  private clearIfCurrent(fingerprint: string, snapshot: string) {
    if (this.pending.get(fingerprint) === snapshot) this.pending.delete(fingerprint);
  }

  private async execute<T>(path: string, session: Session, fingerprint: string, snapshot: string) {
    this.pending.set(fingerprint, snapshot);
    try {
      const result = await request<T>(path, session, JSON.parse(snapshot));
      this.clearIfCurrent(fingerprint, snapshot);
      return result;
    } catch (value) {
      if (value instanceof ApiError && value.status >= 400 && value.status < 500)
        this.clearIfCurrent(fingerprint, snapshot);
      throw value;
    }
  }
}
