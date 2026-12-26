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
  const matchesKind = (route: string) => !kind || route.startsWith('/' + kind + '/');
  const openHits = tabs
    .filter((tab) => matchesKind(tab.route) && permitted(tab.route))
    .map((tab) => ({ id: tab.id, title: tab.title, detail: '', route: tab.route }));
  const openRoutes = new Set(openHits.map((hit) => hit.route));
  return [
    ...openHits,
    ...recent.filter((hit) => {
      const route = hit.route;
      return matchesKind(route) && permitted(route) && !openRoutes.has(route);
    }),
  ];
}
