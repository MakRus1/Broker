import { useEffect, useState } from 'react';
import { api } from './bff';
import type { Session } from './session';

type ContainerGroup = { code: string; name: string; iso_codes: string[] };
type Subscriber = (groups: ContainerGroup[], failure: string) => void;
type Load = {
  controller: AbortController;
  subscribers: Set<Subscriber>;
};

const pending = new WeakMap<Session, Load>();

function startLoad(session: Session) {
  const load: Load = { controller: new AbortController(), subscribers: new Set() };
  pending.set(session, load);

  function finish(groups: ContainerGroup[], failure: string) {
    // An aborted request may settle after a replacement has started.
    if (pending.get(session) !== load) return;
    pending.delete(session);
    for (const notify of load.subscribers) notify(groups, failure);
    load.subscribers.clear();
  }

  api('/api/v1/container-catalog', session, undefined, load.controller.signal).then(
    ({ items }) => finish(items, ''),
    (error: Error) => finish([], error.message),
  );
  return load;
}

export function useContainerTypes(session: Session, enabled = true) {
  const [groups, setGroups] = useState<ContainerGroup[]>([]);
  const [failure, setFailure] = useState('');
  useEffect(() => {
    setGroups([]);
    setFailure('');
    if (!enabled) return;
    const load = pending.get(session) ?? startLoad(session);
    const notify: Subscriber = (items, message) => {
      setGroups(items);
      setFailure(message);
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
  return { groups, types: groups.map(({ code }) => code), failure };
}
