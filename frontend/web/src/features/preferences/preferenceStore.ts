import type { MessageKey } from '../../../../shared/i18n/catalog';
import type { Preference } from '../../shared/api/bff';

export interface PreferenceTransport {
  list(): Promise<Preference[]>;
  save(key: string, value: { value: unknown }, revision: number): Promise<Preference>;
}

// Один последовательный запрос на ключ; разные настройки сохраняются независимо.
export class PreferenceStore {
  private entries = new Map<string, Preference>();
  private pending = new Map<string, unknown>();
  private running = new Map<string, Promise<boolean>>();
  private retryInFlight?: Promise<void>;
  private reading?: {
    keys: Set<string>;
    active: Map<string, Promise<boolean>>;
  };
  private deferredSaves = new Map<string, Promise<boolean> | undefined>();
  private conflicts = new Map<string, { local: unknown; different: boolean }>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private listeners = new Map<() => void, object>();
  private version = 0;
  private keyVersions = new Map<string, number>();
  private keyValues = new Map<string, string | undefined>();
  private refreshVersion = 0;
  private disposed = false;
  error: MessageKey | '' = '';
  constructor(
    private actor: string,
    private subject: string,
    private organization: string,
    private transport: PreferenceTransport,
    entries: Preference[],
    private storage?: Storage,
    private ready = true,
    private defaults: Record<string, unknown> = {},
  ) {
    this.replace(entries);
    if (!ready) this.error = 'preferences.unavailable';
  }
  subscribe = (listener: () => void) => {
    const registration = this.listeners.get(listener) ?? {};
    this.listeners.set(listener, registration);
    return () => {
      if (this.listeners.get(listener) === registration) this.listeners.delete(listener);
    };
  };
  snapshot = () => this.version;
  snapshotFor = (legacyKey: string) =>
    Math.max(this.refreshVersion, this.keyVersions.get(this.key(legacyKey)) ?? 0);
  private emit(key?: string) {
    if (this.disposed) return;
    this.version++;
    if (key) {
      // Сравниваем один раз на изменение, а не в каждой подписке React.
      const value = JSON.stringify(
        this.pending.has(key) ? this.pending.get(key) : this.entries.get(key)?.value.value,
      );
      if (value !== this.keyValues.get(key)) {
        this.keyValues.set(key, value);
        this.keyVersions.set(key, this.version);
      }
    } else this.refreshVersion = this.version;
    for (const [listener, registration] of [...this.listeners]) {
      if (this.listeners.get(listener) === registration) listener();
    }
  }
  private key(legacyKey: string) {
    const prefix = `broker:registry:${encodeURIComponent(this.subject)}:`;
    const key = legacyKey.startsWith(prefix) ? legacyKey.slice(prefix.length) : '';
    return /^[a-zA-Z0-9_.:/-]{1,200}$/.test(key) ? key : '';
  }
  private cacheKey(key: string) {
    return `broker:preferences:${encodeURIComponent(this.actor)}:${this.organization}:${key}`;
  }
  private cache(key: string, value: unknown) {
    try {
      this.storage?.setItem(this.cacheKey(key), JSON.stringify(value));
    } catch {
      /* Работаем в памяти. */
    }
  }
  private replace(entries: Iterable<Preference>) {
    for (const entry of entries) {
      const key = entry.key;
      this.entries.set(key, entry);
      if (this.pending.has(key)) continue;
      this.keyValues.set(key, JSON.stringify(entry.value.value));
      this.cache(key, entry.value.value);
    }
  }
  readPersonal(legacyKey: string): unknown {
    const key = this.key(legacyKey);
    if (!key) return undefined;
    if (this.pending.has(key)) return this.pending.get(key);
    if (this.entries.has(key)) return this.entries.get(key)!.value.value;
    try {
      const saved = this.storage?.getItem(this.cacheKey(key));
      if (saved !== null && saved !== undefined) return JSON.parse(saved);
      if (!this.ready) return undefined;
      // Старое хранилище не знало организацию. Переносим только в первую открытую.
      const owner = this.storage?.getItem(`broker:registry-import:${this.actor}`);
      if (!owner || owner === this.organization) {
        const legacy = this.storage?.getItem(legacyKey);
        if (legacy) return JSON.parse(legacy);
      }
    } catch {
      /* Повреждённые настройки не мешают открыть реестр. */
    }
    return undefined;
  }
  read(legacyKey: string): unknown {
    const personal = this.readPersonal(legacyKey);
    return personal == null ? this.defaults[this.key(legacyKey)] : personal;
  }
  source(legacyKey: string): 'personal' | 'role' | 'builtin' {
    if (this.readPersonal(legacyKey) != null) return 'personal';
    return this.inheritedSource(legacyKey);
  }
  inheritedSource(legacyKey: string): 'role' | 'builtin' {
    return this.defaults[this.key(legacyKey)] != null ? 'role' : 'builtin';
  }
  reset(legacyKey: string) {
    // null сохраняет ревизию и явно отключает личное переопределение.
    // Так устаревший локальный кэш не импортируется повторно.
    this.set(legacyKey, null);
  }
  import(legacyKey: string) {
    const key = this.key(legacyKey);
    if (!key || !this.ready || this.entries.has(key) || this.pending.has(key)) return;
    const value = this.readPersonal(legacyKey);
    if (value === undefined) return;
    try {
      this.storage?.setItem(`broker:registry-import:${this.actor}`, this.organization);
    } catch {
      /* Импорт работает и без записи в localStorage. */
    }
    this.set(legacyKey, value);
  }
  set(legacyKey: string, value: unknown) {
    const key = this.key(legacyKey);
    if (!key || this.disposed) return;
    this.pending.set(key, value);
    this.cache(key, value);
    if (this.reading?.keys.has(key)) this.deferredSaves.delete(key);
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        if (!this.deferSave(key)) void this.flush(key);
      }, 350),
    );
    this.emit(key);
  }
  hasPending(legacyKey: string): boolean {
    return this.pending.has(this.key(legacyKey));
  }
  private deferSave(key: string) {
    // Запоминаем только ту запись, которая ещё выполняется в момент отсрочки.
    if (this.reading?.keys.has(key)) this.deferredSaves.set(key, this.running.get(key));
    return this.deferredSaves.has(key);
  }
  private clearPending(key: string) {
    this.pending.delete(key);
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
    if (!this.pending.size && this.error === 'preferences.saveFailed') this.error = '';
  }
  private flush(key: string): Promise<boolean> {
    const active = this.running.get(key);
    if (active) return active;
    if (!this.ready || !this.pending.has(key) || this.disposed) return Promise.resolve(true);
    const saving = this.savePending(key).finally(() => {
      this.running.delete(key);
    });
    this.running.set(key, saving);
    // Ответ чтения может устареть и для записи, начатой после его запуска.
    this.reading?.active.set(key, saving);
    return saving;
  }
  private async savePending(key: string): Promise<boolean> {
    try {
      while (this.pending.has(key) && !this.disposed) {
        if (this.deferSave(key)) break;
        const value = this.pending.get(key);
        const entry = await this.transport.save(
          key,
          { value },
          this.entries.get(key)?.revision ?? 0,
        );
        this.entries.set(key, entry);
        if (this.pending.get(key) === value) this.clearPending(key);
        this.emit(key);
      }
      return true;
    } catch (error) {
      if ((error as { status?: number } | null | undefined)?.status === 409) {
        try {
          const current = (await this.transport.list()).find((entry) => entry.key === key);
          const matches =
            current &&
            JSON.stringify(current.value.value) === JSON.stringify(this.pending.get(key));
          if (this.retryInFlight) {
            this.conflicts.set(key, { local: this.pending.get(key), different: !matches });
          }
          if (current) {
            this.clearPending(key);
            this.entries.set(key, current);
            this.cache(key, current.value.value);
          }
          if (!matches) {
            this.error = 'preferences.conflict';
          }
        } catch {
          this.error = 'preferences.refreshFailed';
        }
      } else this.error = 'preferences.saveFailed';
      this.emit(key);
      return false;
    }
  }
  retry(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.retryInFlight) return this.retryInFlight;
    // Транспорт может синхронно вызвать retry во время запуска чтения.
    let start!: () => void;
    const retry = new Promise<void>((resolve) => {
      start = () => resolve(this.retryOnce());
    }).finally(() => {
      this.conflicts.clear();
      this.retryInFlight = undefined;
    });
    this.retryInFlight = retry;
    start();
    return retry;
  }
  private reconcile(key: string, current?: Preference, confirmed?: Preference) {
    const pending = this.pending.has(key);
    if (!pending && !confirmed) return;
    if ((current?.revision ?? 0) === (this.entries.get(key)?.revision ?? 0)) return;
    const value = pending ? this.pending.get(key) : confirmed?.value.value;
    if (JSON.stringify(current?.value.value) !== JSON.stringify(value)) {
      this.error = 'preferences.remoteConflict';
    }
    if (pending) this.clearPending(key);
  }
  private latest(saved: Preference | undefined, remote?: Preference) {
    return saved && saved.revision > (remote?.revision ?? 0) ? saved : remote;
  }
  private async retryOnce() {
    const active = new Map(this.running);
    const previous = new Map(this.entries);
    const hasConflict = () => [...this.conflicts.values()].some((item) => item.different);
    // Чтение задерживает только изменения ключей, уже ожидающих синхронизации.
    this.reading = {
      keys: new Set([...this.pending.keys(), ...active.keys()]),
      active,
    };
    let entries: Preference[];
    try {
      entries = await this.transport.list();
    } catch {
      if (this.disposed) return;
      this.reading = undefined;
      if (!hasConflict()) this.error = 'preferences.retryLater';
      this.emit();
      // Таймер занятого ключа не должен повторять неудавшуюся запись.
      await Promise.all(
        [...this.deferredSaves].map(async ([key, saving]) => {
          const succeeded = !saving || (await saving);
          this.deferredSaves.delete(key);
          if (succeeded) await this.flush(key);
        }),
      );
      return;
    }
    if (this.disposed) return;
    this.reading = undefined;
    this.deferredSaves.clear();
    this.ready = true;
    if (!hasConflict()) this.error = '';
    // Сверяем по первому совпадению, в памяти и кэше оставляем последнее.
    const firstByKey = new Map<string, Preference>();
    const lastActive = new Map<string, Preference>();
    const available: Preference[] = [];
    for (const entry of entries) {
      const key = entry.key;
      if (!firstByKey.has(key)) firstByKey.set(key, entry);
      if (active.has(key)) lastActive.set(key, entry);
      else available.push(entry);
    }

    // Каждый занятый ключ сверяем после его записи, не задерживая остальные.
    const waiting = [...active].map(async ([key, saving]) => {
      const inProgress = this.running.get(key) === saving;
      this.deferredSaves.set(key, saving);
      const succeeded = await saving;
      if (this.disposed) return;
      this.deferredSaves.delete(key);
      // Защищаем только ревизию, подтверждённую после начала чтения.
      const entry = this.entries.get(key);
      const confirmed = entry !== previous.get(key) ? entry : undefined;
      const remote = this.latest(confirmed, firstByKey.get(key));
      // Подтверждённая запись хранит локальное значение и после очистки очереди.
      // Чтение при повторе может быть свежее ответа на 409. Проверяем его
      // по исходной правке, даже если обработчик 409 уже снял её с очереди.
      const conflict = this.conflicts.get(key);
      if (conflict && remote && remote.revision > (confirmed?.revision ?? 0)) {
        this.conflicts.delete(key);
        if (!hasConflict() && this.error === 'preferences.conflict') this.error = '';
        if (
          !this.pending.has(key) &&
          JSON.stringify(remote.value.value) !== JSON.stringify(conflict.local)
        ) {
          this.error = 'preferences.remoteConflict';
        }
      }
      this.reconcile(key, remote, succeeded ? confirmed : undefined);
      const current = this.latest(confirmed, lastActive.get(key));
      if (current) this.replace([current]);
      this.emit();
      // Ошибка записи после чтения сохраняется до следующей штатной попытки.
      if (succeeded || !inProgress) await this.flush(key);
    });
    const pending = [...this.pending.keys()].filter((key) => !active.has(key));
    for (const key of pending) this.reconcile(key, firstByKey.get(key));
    this.replace(available);
    this.emit();
    await Promise.all([...waiting, ...pending.map((key) => this.flush(key))]);
  }
  dispose() {
    this.disposed = true;
    this.reading = undefined;
    this.deferredSaves.clear();
    this.timers.forEach(clearTimeout);
    this.listeners.clear();
  }
}
