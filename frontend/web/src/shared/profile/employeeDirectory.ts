import { api } from '../api/bff';
import type { Session } from '../api/session';

export interface Employee {
  subject: string;
  display_name: string;
  username?: string;
}

// Bound to the session object: names are not persisted or shared between sessions.
const directories = new WeakMap<Session, Map<string, Employee>>();
export function rememberEmployees(session: Session, employees: Employee[]) {
  let directory = directories.get(session);
  if (!directory) directories.set(session, (directory = new Map()));
  for (const employee of employees) directory.set(employee.subject, employee);
}
export function cachedEmployee(session: Session, subject: string) {
  return directories.get(session)?.get(subject);
}
export async function loadEmployee(session: Session, subject: string, signal: AbortSignal) {
  const result = await api(
    '/api/organizations/employees/list',
    session,
    { subject, limit: 1 },
    signal,
  );
  if (!signal.aborted) rememberEmployees(session, result.items);
  return result.items.find((employee) => employee.subject === subject);
}

/** Строки одной истории делят запрос, пока его ждёт хотя бы одна из них. */
export function createHistoryLoader(session: Session) {
  const loaded = new Set<string>();
  const pending = new Map<
    string,
    { controller: AbortController; result: Promise<Employee | undefined>; readers: number }
  >();

  return async (subject: string, signal: AbortSignal) => {
    if (!subject.trim() || signal.aborted) return undefined;
    if (loaded.has(subject)) return cachedEmployee(session, subject);

    let request = pending.get(subject);
    if (!request) {
      const controller = new AbortController();
      const result = loadEmployee(session, subject, controller.signal)
        .then((employee) => {
          if (!controller.signal.aborted) loaded.add(subject);
          return employee;
        })
        .finally(() => {
          if (pending.get(subject)?.controller === controller) pending.delete(subject);
        });
      request = { controller, result, readers: 0 };
      pending.set(subject, request);
    }

    const shared = request;
    shared.readers++;
    const cancel = () => {
      if (--shared.readers === 0 && pending.get(subject) === shared) {
        pending.delete(subject);
        shared.controller.abort();
      }
    };
    signal.addEventListener('abort', cancel, { once: true });
    try {
      const employee = await shared.result;
      return signal.aborted ? undefined : employee;
    } finally {
      signal.removeEventListener('abort', cancel);
    }
  };
}
