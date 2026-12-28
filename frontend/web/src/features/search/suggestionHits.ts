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
  const matchedTabs: { tab: WorkspaceTab; route: string }[] = [];
  tabs.forEach((tab) => {
    const route = tab.route;
    if (matchesKind(route) && permitted(route)) matchedTabs.push({ tab, route });
  });
  const openHits = matchedTabs.map(({ tab, route }) => ({
    id: tab.id,
    title: tab.title,
    detail: '',
    route,
  }));
  const openRoutes = new Set(openHits.map((hit) => hit.route));
  return [
    ...openHits,
    ...recent.filter((hit) => {
      const route = hit.route;
      return matchesKind(route) && permitted(route) && !openRoutes.has(route);
    }),
  ];
}
