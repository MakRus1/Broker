import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceTab } from '../../app/workspace';
import type { SearchHit } from './searchSources';
import { suggestionHits } from './suggestionHits';

const hit = (route: string): SearchHit => ({ id: route, title: route, detail: '', route });
const tab = (route: string) => ({ id: route, title: route, route }) as WorkspaceTab;

describe('suggestionHits', () => {
  it('does not traverse cards when closed or when the trimmed query is long', () => {
    const inaccessible = new Proxy([], {
      get() {
        throw new Error('cards traversed');
      },
    });
    const permitted = vi.fn(() => true);
    expect(suggestionHits(false, '', inaccessible, inaccessible, '', permitted)).toEqual([]);
    expect(suggestionHits(true, ' ab ', inaccessible, inaccessible, '', permitted)).toEqual([]);
    expect(permitted).not.toHaveBeenCalled();
  });

  it('uses current cards for short queries, respecting permissions, order, duplicates and section', () => {
    const tabs = [tab('/shipments/1'), tab('/contracts/2'), tab('/shipments/denied')];
    const recent = [hit('/shipments/1'), hit('/shipments/3'), hit('/contracts/4')];
    const permitted = (route: string) => !route.endsWith('/denied');
    expect(suggestionHits(true, ' a ', tabs, recent, '', permitted).map((v) => v.route)).toEqual([
      '/shipments/1',
      '/contracts/2',
      '/shipments/3',
      '/contracts/4',
    ]);
    expect(
      suggestionHits(true, '', [...tabs, tab('/shipments/5')], recent, 'shipments', permitted).map(
        (v) => v.route,
      ),
    ).toEqual(['/shipments/1', '/shipments/5', '/shipments/3']);
  });
});
