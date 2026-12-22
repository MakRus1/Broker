import type { WorkspaceTab } from '../../app/workspace';
import type { SearchHit } from './searchSources';

export function suggestionHits(
  open: boolean,
  term: string,
  tabs: WorkspaceTab[],
  recent: SearchHit[],
  kind: string,
  permitted: (route: string) => boolean,
): SearchHit[] {
  if (!open || term.trim().length >= 2) return [];
  const openHits = tabs
    .filter((tab) => permitted(tab.route))
    .map((tab) => ({ id: tab.id, title: tab.title, detail: '', route: tab.route }));
  const openRoutes = new Set(openHits.map((hit) => hit.route));
  return [
    ...openHits,
    ...recent.filter((hit) => permitted(hit.route) && !openRoutes.has(hit.route)),
  ].filter((hit) => !kind || hit.route.startsWith('/' + kind + '/'));
}
