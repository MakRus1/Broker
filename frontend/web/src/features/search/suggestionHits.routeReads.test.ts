import { expect, it, vi } from 'vitest';
import type { WorkspaceTab } from '../../app/workspace';
import type { SearchHit } from './searchSources';
import { suggestionHits } from './suggestionHits';

it('reads each tab route once while preserving permissions and suggestions', () => {
  const reads = [0, 0, 0, 0];
  const routes = ['/shipments/1', '/shipments/denied', '/contracts/2', '/shipments/5'];
  const tabs = routes.map(
    (route, index) =>
      ({
        id: `tab-${index}`,
        title: index === 0 ? 'Я вкладка' : 'А вкладка',
        get route() {
          reads[index] += 1;
          return route;
        },
      }) as WorkspaceTab,
  );
  const recent: SearchHit[] = [
    { id: 'duplicate', title: 'Дубликат', detail: '', route: '/shipments/1' },
    { id: 'recent', title: 'Я недавняя', detail: 'Детали', route: '/shipments/3' },
    { id: 'recent-2', title: 'А недавняя', detail: 'Детали 2', route: '/shipments/6' },
    { id: 'foreign', title: 'Другая', detail: '', route: '/contracts/4' },
    { id: 'denied', title: 'Запрещённая', detail: '', route: '/shipments/denied' },
  ];
  const permitted = vi.fn((route: string) => !route.endsWith('/denied'));

  expect(suggestionHits(true, ' a ', tabs, recent, 'shipments', permitted)).toEqual([
    { id: 'tab-0', title: 'Я вкладка', detail: '', route: '/shipments/1' },
    { id: 'tab-3', title: 'А вкладка', detail: '', route: '/shipments/5' },
    recent[1],
    recent[2],
  ]);
  expect(reads).toEqual([1, 1, 1, 1]);
  expect(permitted.mock.calls.map(([route]) => route)).toEqual([
    '/shipments/1',
    '/shipments/denied',
    '/shipments/5',
    '/shipments/1',
    '/shipments/3',
    '/shipments/6',
    '/shipments/denied',
  ]);

  permitted.mockClear();
  expect(suggestionHits(false, '', tabs, recent, 'shipments', permitted)).toEqual([]);
  expect(reads).toEqual([1, 1, 1, 1]);
  expect(permitted).not.toHaveBeenCalled();
});
