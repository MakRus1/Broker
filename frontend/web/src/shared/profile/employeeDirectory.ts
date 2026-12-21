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

async function fetchEmployee(session: Session, subject: string, signal: AbortSignal) {
  const result = await api(
    '/api/organizations/employees/list',
    session,
    { subject, limit: 1 },
    signal,
  );
  if (!signal.aborted) rememberEmployees(session, result.items);
  return result.items.find((employee) => employee.subject === subject);
}

type EmployeeResult = Awaited<ReturnType<typeof fetchEmployee>>;
type Reader = {
  resolve: (employee: EmployeeResult) => void;
  reject: (error: unknown) => void;
};
type DirectRequest = {
  controller: AbortController;
  readers: Set<Reader>;
};

const directRequests = new WeakMap<Session, Map<string, DirectRequest>>();

function startRequest(session: Session, subject: string, pending: Map<string, DirectRequest>) {
  const request: DirectRequest = { controller: new AbortController(), readers: new Set() };
  pending.set(subject, request);
  const finish = (notify: (reader: Reader) => void) => {
    if (pending.get(subject) !== request) return;
    pending.delete(subject);
    request.readers.forEach(notify);
    request.readers.clear();
  };
  fetchEmployee(session, subject, request.controller.signal).then(
    (employee) => finish((reader) => reader.resolve(employee)),
    (error) => finish((reader) => reader.reject(error)),
  );
  return request;
}

export async function loadEmployee(session: Session, subject: string, signal: AbortSignal) {
  if (signal.aborted) return undefined;
  let pending = directRequests.get(session);
  if (!pending) directRequests.set(session, (pending = new Map()));
  const request = pending.get(subject) ?? startRequest(session, subject, pending);

  return new Promise<EmployeeResult>((resolve, reject) => {
    const reader: Reader = {
      resolve(employee) {
        signal.removeEventListener('abort', cancel);
        resolve(employee);
      },
      reject(error) {
        signal.removeEventListener('abort', cancel);
        reject(error);
      },
    };
    const cancel = () => {
      request.readers.delete(reader);
      if (request.readers.size === 0 && pending.get(subject) === request) {
        pending.delete(subject);
        request.controller.abort();
      }
      reader.resolve(undefined);
    };
    request.readers.add(reader);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });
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
      const result = fetchEmployee(session, subject, controller.signal)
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
