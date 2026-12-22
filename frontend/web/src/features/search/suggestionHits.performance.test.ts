import { expect, it } from 'vitest';
import type { WorkspaceTab } from '../../app/workspace';
import type { SearchHit } from './searchSources';
import { suggestionHits } from './suggestionHits';

it('bounds route reads for long disjoint lists of open and recent cards', () => {
  const size = 512;
  const tabs = Array.from({ length: size }, (_, index) => {
    const route = `/shipments/open-${index}`;
    return { id: route, title: route, route } as WorkspaceTab;
  });
  let recentRouteReads = 0;
  const recent = Array.from({ length: size }, (_, index): SearchHit => {
    const route = `/shipments/recent-${index}`;
    return {
      id: route,
      title: route,
      detail: '',
      get route() {
        recentRouteReads += 1;
        return route;
      },
    };
  });

  const results = suggestionHits(true, ' a ', tabs, recent, 'shipments', () => true);

  expect(recentRouteReads).toBeLessThanOrEqual(tabs.length + 2 * recent.length);
  expect(results.map((hit) => hit.id)).toEqual([...tabs, ...recent].map((hit) => hit.id));
});
