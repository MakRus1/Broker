import { describe, expect, it, vi } from 'vitest';
import type { WorkspaceTab } from '../../app/workspace';
import type { SearchHit } from './searchSources';
import { suggestionHits } from './suggestionHits';

const tab = (route: string) => ({ id: route, title: route, route }) as WorkspaceTab;
const hit = (route: string): SearchHit => ({ id: route, title: route, detail: '', route });

describe('suggestionHits section permissions', () => {
  const tabs = [
    tab('/shipments/1'),
    tab('/shipments-extra/2'),
    tab('/contracts/3'),
    tab('/shipments/denied'),
  ];
  const recent = [
    hit('/shipments/1'),
    hit('/shipments-extra/4'),
    hit('/contracts/5'),
    hit('/shipments/6'),
    hit('/shipments/denied-recent'),
  ];

  it('checks permissions only for the selected section before collecting suggestions', () => {
    const permitted = vi.fn((route: string) => !route.includes('/denied'));

    const results = suggestionHits(true, ' a ', tabs, recent, 'shipments', permitted);

    expect(permitted.mock.calls.map(([route]) => route)).toEqual([
      '/shipments/1',
      '/shipments/denied',
      '/shipments/1',
      '/shipments/6',
      '/shipments/denied-recent',
    ]);
    expect(results.map((result) => result.route)).toEqual(['/shipments/1', '/shipments/6']);
  });

  it('checks every route without a section restriction and retains order and deduplication', () => {
    const permitted = vi.fn((route: string) => !route.includes('/denied'));

    const results = suggestionHits(true, '', tabs, recent, '', permitted);

    expect(permitted.mock.calls.map(([route]) => route)).toEqual([
      ...tabs.map((item) => item.route),
      ...recent.map((item) => item.route),
    ]);
    expect(results.map((result) => result.route)).toEqual([
      '/shipments/1',
      '/shipments-extra/2',
      '/contracts/3',
      '/shipments-extra/4',
      '/contracts/5',
      '/shipments/6',
    ]);
  });

  it('does not check permissions when closed or when the trimmed query is long', () => {
    const permitted = vi.fn(() => true);

    expect(suggestionHits(false, '', tabs, recent, 'shipments', permitted)).toEqual([]);
    expect(suggestionHits(true, ' ab ', tabs, recent, 'shipments', permitted)).toEqual([]);
    expect(permitted).not.toHaveBeenCalled();
  });
});
