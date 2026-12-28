export const REGISTRY_MAX_AGE_MS = 60_000;

// Данные и курсоры остаются в компоненте. Здесь только актуальность одной загрузки,
// без глобального кеша ответов и накопления предыдущих вариантов фильтров.
export class RegistryFreshness {
  private loaded?: { identity: readonly unknown[]; revision: number; at: number };
  clear() {
    this.loaded = undefined;
  }
  isFresh(identity: readonly unknown[], revision: number, now = Date.now()) {
    const loaded = this.loaded;
    return (
      !!loaded &&
      Number.isSafeInteger(revision) &&
      revision >= 0 &&
      Number.isSafeInteger(now) &&
      now >= 0 &&
      loaded.revision === revision &&
      now >= loaded.at &&
      now - loaded.at < REGISTRY_MAX_AGE_MS &&
      loaded.identity.length === identity.length &&
      loaded.identity.every((value, index) => Object.is(value, identity[index]))
    );
  }
  complete(identity: readonly unknown[], revision: number, now = Date.now()) {
    if (!Number.isSafeInteger(revision) || revision < 0 || !Number.isSafeInteger(now) || now < 0) {
      this.clear();
      return;
    }
    this.loaded = { identity: [...identity], revision, at: now };
  }
}
