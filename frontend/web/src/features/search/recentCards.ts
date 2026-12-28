import type { SearchHit } from './searchSources';

export function restoreRecentCards(raw: unknown): SearchHit[] {
  if (!Array.isArray(raw)) return [];
  const result: SearchHit[] = [];
  const length = raw.length;
  for (let i = 0; i < length && result.length < 12; i++) {
    if (!(i in raw)) continue;
    const v = raw[i];
    if (
      v &&
      typeof v.title === 'string' &&
      v.title.length <= 300 &&
      v.title.trim().length > 0 &&
      typeof v.route === 'string' &&
      /^\/[a-z-]+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v.route) &&
      typeof v.id === 'string'
    ) {
      result.push({ ...v, detail: typeof v.detail === 'string' ? v.detail : '' });
    }
  }
  return result;
}
