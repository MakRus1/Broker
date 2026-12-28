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
  for (const employee of employees) {
    if (employee.subject.trim()) directory.set(employee.subject, employee);
  }
}
export function cachedEmployee(session: Session, subject: string) {
  return directories.get(session)?.get(subject);
}

function fetchEmployees(session: Session, subject: string, signal: AbortSignal) {
  return api('/api/organizations/employees/list', session, { subject, limit: 1 }, signal);
}

type EmployeeResult = Awaited<ReturnType<typeof fetchEmployees>>['items'][number] | undefined;
type Reader = {
  resolve: (employee: EmployeeResult) => void;
  reject: (error: unknown) => void;
};
type EmployeeRequest = {
  controller: AbortController;
  readers: Set<Reader>;
};
type PendingRequests = Map<string, EmployeeRequest>;

const directRequests = new WeakMap<Session, PendingRequests>();

async function runRequest(
  session: Session,
  subject: string,
  pending: PendingRequests,
  request: EmployeeRequest,
  loaded?: Set<string>,
) {
  const finish = (notify: (reader: Reader) => void) => {
    pending.delete(subject);
    request.readers.forEach(notify);
    request.readers.clear();
  };
  try {
    const { items } = await fetchEmployees(session, subject, request.controller.signal);
    if (pending.get(subject) !== request) return;
    const employee = items.find((item) => item.subject === subject);
    rememberEmployees(session, items);
    loaded?.add(subject);
    finish((reader) => reader.resolve(employee));
  } catch (error) {
    if (pending.get(subject) === request) finish((reader) => reader.reject(error));
  }
}

function readEmployee(
  session: Session,
  subject: string,
  signal: AbortSignal,
  pending: PendingRequests,
  loaded?: Set<string>,
) {
  const existing = pending.get(subject);
  const request: EmployeeRequest = existing ?? {
    controller: new AbortController(),
    readers: new Set(),
  };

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
    signal.addEventListener('abort', cancel, { once: true });
    if (!existing) {
      pending.set(subject, request);
      void runRequest(session, subject, pending, request, loaded);
    }
  });
}

export async function loadEmployee(session: Session, subject: string, signal: AbortSignal) {
  if (signal.aborted || !subject.trim()) return undefined;
  let pending = directRequests.get(session);
  if (!pending) directRequests.set(session, (pending = new Map()));
  return readEmployee(session, subject, signal, pending);
}

/** Строки одной истории делят запрос, пока его ждёт хотя бы одна из них. */
export function createHistoryLoader(session: Session) {
  const loaded = new Set<string>();
  const pending: PendingRequests = new Map();

  return async (subject: string, signal: AbortSignal) => {
    if (!subject.trim() || signal.aborted) return undefined;
    if (loaded.has(subject)) return cachedEmployee(session, subject);
    return readEmployee(session, subject, signal, pending, loaded);
  };
}
