import { useEffect, useState } from 'react';
import { api } from './bff';
import type { Session } from './session';

type ContainerGroup = { code: string; name: string; iso_codes: string[] };
type Catalog = { groups: ContainerGroup[]; types: string[]; failure: string };
type Subscriber = (catalog: Catalog) => void;
type Load = {
  controller: AbortController;
  subscribers: Set<Subscriber>;
};

const pending = new WeakMap<Session, Load>();

function startLoad(session: Session) {
  const load: Load = { controller: new AbortController(), subscribers: new Set() };
  pending.set(session, load);

  function finish(groups: ContainerGroup[], failure: string) {
    // Ответ отменённого запроса может прийти после запуска нового.
    if (pending.get(session) !== load) return;
    pending.delete(session);
    const catalog: Catalog = { groups, types: groups.map(({ code }) => code), failure };
    for (const notify of load.subscribers) notify(catalog);
    load.subscribers.clear();
  }

  api('/api/v1/container-catalog', session, undefined, load.controller.signal).then(
    ({ items }) => finish(items, ''),
    (error: Error) => finish([], error.message),
  );
  return load;
}

export function useContainerTypes(session: Session, enabled = true) {
  const [empty] = useState({ groups: [] as ContainerGroup[], types: [] as string[], failure: '' });
  const [result, setResult] = useState<{ session: Session; catalog: typeof empty } | null>(null);
  useEffect(() => {
    setResult(null);
    if (!enabled) return;
    const load = pending.get(session) ?? startLoad(session);
    const notify: Subscriber = (catalog) => {
      setResult({ session, catalog });
    };
    load.subscribers.add(notify);
    return () => {
      load.subscribers.delete(notify);
      if (load.subscribers.size === 0 && pending.get(session) === load) {
        pending.delete(session);
        load.controller.abort();
      }
    };
  }, [session, enabled]);
  // Эффект смены сессии ещё не выполнен на первом отображении.
  return enabled && result?.session === session ? result.catalog : empty;
}
