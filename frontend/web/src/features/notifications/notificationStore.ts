export type NotificationLevel = 'success' | 'warning' | 'error' | 'info';
export interface NotificationInput {
  id?: string;
  remote?: boolean;
  message: string;
  level: NotificationLevel;
  route?: string;
  action?: { label: string; run: () => void | Promise<void> };
}
export interface NotificationItem extends NotificationInput {
  id: string;
  createdAt: number;
  read: boolean;
  toast: boolean;
  resolved: boolean;
}

function sameNotification(a: NotificationItem, b: NotificationItem) {
  return (
    a === b ||
    (a.id === b.id &&
      a.remote === b.remote &&
      a.message === b.message &&
      a.level === b.level &&
      a.route === b.route &&
      a.action?.label === b.action?.label &&
      a.action?.run === b.action?.run &&
      Object.is(a.createdAt, b.createdAt) &&
      a.read === b.read &&
      a.toast === b.toast &&
      a.resolved === b.resolved)
  );
}

export class NotificationStore {
  private items: NotificationItem[] = [];
  private remoteRead?: (ids: string[], dismiss?: boolean) => Promise<void>;
  private pendingRead = new Map<string, symbol>();
  private hidden = new Set<string>();
  private remoteGeneration = 0;
  private remoteInitialized = false;
  private seenRemote = new Set<string>();
  setRemoteRead = (read: (ids: string[], dismiss?: boolean) => Promise<void>) => {
    this.remoteRead = read;
  };
  mergeRemote = (incoming: NotificationItem[]) => {
    const known = new Set(incoming.map((item) => item.id));
    incoming.filter((item) => item.read).forEach((item) => this.pendingRead.delete(item.id));
    const previous = new Map(this.items.map((item) => [item.id, item]));
    const merged = [
      ...incoming
        .filter((item) => !this.hidden.has(item.id))
        .map((item) => ({
          ...item,
          read: item.read || this.pendingRead.has(item.id),
          toast:
            !(item.read || this.pendingRead.has(item.id)) &&
            (previous.get(item.id)?.toast ??
              (this.remoteInitialized && !this.seenRemote.has(item.id))),
        })),
      ...this.items.filter((item) => !known.has(item.id)),
    ]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 100);
    incoming.forEach((item) => this.seenRemote.add(item.id));
    this.remoteInitialized = true;
    let toasts = 0;
    const items = merged.map((item) =>
      item.toast && ++toasts > 3 ? { ...item, toast: false } : item,
    );
    if (
      items.length === this.items.length &&
      items.every((item, index) => sameNotification(item, this.items[index]))
    )
      return;
    this.update(items);
  };
  clearRemote = () => {
    this.remoteGeneration++;
    this.pendingRead.clear();
    this.hidden.clear();
    this.remoteInitialized = false;
    this.seenRemote.clear();
    if (this.items.some((item) => item.remote))
      this.update(this.items.filter((item) => !item.remote));
  };
  private listeners = new Map<() => void, symbol>();
  subscribe = (listener: () => void) => {
    const registration = this.listeners.get(listener) ?? Symbol();
    this.listeners.set(listener, registration);
    return () => {
      if (this.listeners.get(listener) === registration) this.listeners.delete(listener);
    };
  };
  snapshot = () => this.items;
  private update(items: NotificationItem[]) {
    this.items = items;
    const listeners = Array.from(this.listeners);
    listeners.forEach(([listener, registration]) => {
      if (this.listeners.get(listener) === registration) listener();
    });
  }
  publish = (input: NotificationInput) => {
    const id = input.id ?? crypto.randomUUID();
    const old = this.items.find((item) => item.id === id);
    if (old && !old.resolved && old.message === input.message && old.level === input.level) {
      if (!old.remote && !input.remote) {
        const updated = { ...old, route: input.route, action: input.action };
        if (!sameNotification(old, updated)) {
          this.update(this.items.map((item) => (item === old ? updated : item)));
        }
      }
      return id;
    }
    this.update(
      [
        { ...input, id, createdAt: Date.now(), read: false, toast: true, resolved: false },
        ...this.items.filter((item) => item.id !== id),
      ].slice(0, 100),
    );
    return id;
  };
  hideToast = (id: string) => {
    if (!this.items.some((item) => item.id === id && item.toast)) return;
    this.update(this.items.map((item) => (item.id === id ? { ...item, toast: false } : item)));
  };
  markRead = (id?: string) => {
    if (!this.items.some((item) => (!id || item.id === id) && (!item.read || item.toast))) return;
    const ids = this.items
      .filter((item) => item.remote && !item.read && (!id || item.id === id))
      .map((item) => item.id);
    const generation = this.remoteGeneration;
    const request = Symbol();
    ids.forEach((value) => this.pendingRead.set(value, request));
    if (ids.length && this.remoteRead)
      void this.remoteRead(ids).catch(() => {
        if (generation !== this.remoteGeneration) return;
        const rejected = new Set<string>();
        for (const value of ids) {
          if (this.pendingRead.get(value) !== request) continue;
          this.pendingRead.delete(value);
          rejected.add(value);
        }
        this.update(
          this.items.map((item) =>
            item.remote && rejected.has(item.id) ? { ...item, read: false } : item,
          ),
        );
      });
    this.update(
      this.items.map((item) =>
        !id || item.id === id ? { ...item, read: true, toast: false } : item,
      ),
    );
  };
  resolve = (id: string) => {
    if (!this.items.some((item) => item.id === id && !item.resolved)) return;
    this.update(
      this.items.map((item) =>
        item.id === id
          ? { ...item, resolved: true, read: true, toast: false, action: undefined }
          : item,
      ),
    );
  };
  clearRead = () => {
    if (!this.items.some((item) => item.read)) return;
    const generation = this.remoteGeneration;
    const removed = this.items.filter((item) => item.read && item.remote);
    removed.forEach((item) => this.hidden.add(item.id));
    this.update(this.items.filter((item) => !item.read));
    if (removed.length && this.remoteRead)
      void this.remoteRead(
        removed.map((item) => item.id),
        true,
      ).catch(() => {
        if (generation !== this.remoteGeneration) return;
        removed.forEach((item) => this.hidden.delete(item.id));
        this.mergeRemote(removed);
      });
  };
}
