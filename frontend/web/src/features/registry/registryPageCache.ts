export interface RegistryPage<T, Cursor> {
  items: T[];
  next_cursor?: Cursor | null;
}
interface StoredPage<T, Cursor> {
  cursor: Cursor | undefined;
  next: Cursor | undefined;
  start: number;
  ids: string[];
  items?: T[];
}
export class RegistryPageChanged extends Error {}

function selectionAborted() {
  return new Error('Selection request aborted');
}

function fetchSelectionPage<T>(load: () => Promise<T>, signal: AbortSignal) {
  let onAbort: () => void;
  return new Promise<T>((resolve, reject) => {
    onAbort = () => reject(selectionAborted());
    signal.addEventListener('abort', onAbort);
    load().then(resolve, reject);
  }).finally(() => signal.removeEventListener('abort', onAbort));
}

// Only identities/cursors survive eviction. Payload is bounded by pages near the viewport.
export class RegistryPageCache<T extends { id: string }, Cursor> {
  readonly pages: StoredPage<T, Cursor>[] = [];
  rows: { id: string }[] = [];
  protectedPages = new Set<number>();
  private readonly pageById = new Map<string, number>();
  private readonly loadedPages = new Set<number>();
  private readonly seenCursors = new Set<string | undefined>();
  constructor(readonly limit = 8) {}
  get more() {
    return !!this.pages.length && this.pages.at(-1)!.next !== undefined;
  }
  get next() {
    return this.pages.at(-1)?.next;
  }
  append(page: RegistryPage<T, Cursor>) {
    const cursorKey = page.next_cursor != null ? JSON.stringify(page.next_cursor) : undefined;
    if (
      page.next_cursor != null &&
      (!page.items.length ||
        cursorKey === JSON.stringify(this.next) ||
        this.seenCursors.has(cursorKey))
    )
      throw new RegistryPageChanged('Registry cursor did not advance');
    const ids = page.items.map((item) => item.id);
    if (ids.some((id) => this.pageById.has(id)) || new Set(ids).size !== ids.length)
      throw new RegistryPageChanged('Registry page identities changed');
    const index = this.pages.length;
    if (page.next_cursor != null) this.seenCursors.add(cursorKey);
    this.pages.push({
      cursor: this.next,
      next: page.next_cursor ?? undefined,
      start: this.rows.length,
      ids,
      items: page.items,
    });
    for (const id of ids) this.pageById.set(id, index);
    this.loadedPages.add(index);
    this.rows = [...this.rows, ...ids.map((id) => ({ id }))];
  }
  validate(index: number, page: RegistryPage<T, Cursor>) {
    const stored = this.pages[index];
    if (
      !stored ||
      stored.ids.length !== page.items.length ||
      stored.ids.some((id, i) => id !== page.items[i].id) ||
      JSON.stringify(stored.next) !== JSON.stringify(page.next_cursor ?? undefined)
    )
      throw new RegistryPageChanged('Registry page identities changed');
  }
  restore(index: number, page: RegistryPage<T, Cursor>) {
    this.validate(index, page);
    this.pages[index].items = page.items;
    this.loadedPages.add(index);
  }
  async readRows(
    ids: ReadonlySet<string>,
    fetch: (cursor: Cursor | undefined) => Promise<RegistryPage<T, Cursor>>,
    signal: AbortSignal,
  ) {
    const selected: T[] = [];
    const indices = new Set<number>();
    let hasMissingId = false;
    for (const id of ids) {
      const index = this.pageById.get(id);
      if (index === undefined) hasMissingId = true;
      else indices.add(index);
    }
    if (indices.size && signal.aborted) throw selectionAborted();
    if (hasMissingId) throw new RegistryPageChanged('Registry selection changed');
    for (const index of [...indices].sort((a, b) => a - b)) {
      if (signal.aborted) throw selectionAborted();
      const stored = this.pages[index];
      const page = stored.items
        ? { items: stored.items, next_cursor: stored.next }
        : await fetchSelectionPage(() => fetch(stored.cursor), signal);
      if (signal.aborted) throw selectionAborted();
      this.validate(index, page);
      selected.push(...page.items.filter((item) => ids.has(item.id)));
    }
    if (selected.length !== ids.size) throw new RegistryPageChanged('Registry selection changed');
    return selected;
  }
  pageAt(row: number) {
    let low = 0,
      high = this.pages.length - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (this.pages[mid].start <= row) low = mid;
      else high = mid - 1;
    }
    return low;
  }
  get(row: number) {
    const page = this.pages[this.pageAt(row)];
    return page?.items?.[row - page.start];
  }
  protect(indices: readonly number[]) {
    this.protectedPages = new Set<number>();
    for (const row of indices) {
      const page = this.pageAt(row);
      for (let i = Math.max(0, page - 1); i <= Math.min(this.pages.length - 1, page + 1); i++)
        this.protectedPages.add(i);
    }
  }
  evict() {
    if (this.loadedPages.size <= this.limit) return;

    const center = this.protectedPages.values().next().value ?? this.pages.length - 1;
    const candidates = [...this.loadedPages]
      .filter((index) => !this.protectedPages.has(index))
      .sort((a, b) => Math.abs(b - center) - Math.abs(a - center) || a - b);
    for (const index of candidates) {
      if (this.loadedPages.size <= this.limit) break;
      this.pages[index].items = undefined;
      this.loadedPages.delete(index);
    }
  }
  get items() {
    return [...this.loadedPages]
      .sort((a, b) => a - b)
      .flatMap((index) => this.pages[index].items ?? []);
  }
}
export interface RegistryPageSource<T extends { id: string }> {
  rows: readonly { id: string }[];
  get: (index: number) => T | undefined;
  ensure: (indices: readonly number[]) => void;
  failed: (index: number) => boolean;
  retry: (index: number) => void;
}
