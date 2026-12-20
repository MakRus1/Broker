import { request, ApiError } from './http';
import type { Session } from './session';

// При неопределённом результате повторяем команду с исходным ключом и редакцией.
export class Commands {
  private pending = new Map<string, object>();

  send<T>(path: string, session: Session, body: object): Promise<T> {
    const { fingerprint, candidate } = this.prepare(path, body);
    return this.execute<T>(path, session, fingerprint, candidate);
  }

  prepareChecked<T>(
    path: string,
    session: Session,
    body: object,
    check: (candidate: object) => object | undefined,
  ) {
    const { fingerprint, candidate } = this.prepare(path, body);
    const checked = check(candidate);
    return checked ? () => this.execute<T>(path, session, fingerprint, checked) : undefined;
  }

  private prepare(path: string, body: object) {
    const {
      expected_revision: _revision,
      expected_plan_revision: _planRevision,
      ...intent
    } = body as Record<string, unknown>;
    const fingerprint = path + JSON.stringify(intent);
    const candidate = this.pending.get(fingerprint) ?? {
      ...body,
      idempotency_key: crypto.randomUUID(),
    };
    return { fingerprint, candidate };
  }

  private async execute<T>(path: string, session: Session, fingerprint: string, body: object) {
    this.pending.set(fingerprint, body);
    try {
      const result = await request<T>(path, session, body);
      this.pending.delete(fingerprint);
      return result;
    } catch (value) {
      if (value instanceof ApiError && value.status >= 400 && value.status < 500)
        this.pending.delete(fingerprint);
      throw value;
    }
  }
}
