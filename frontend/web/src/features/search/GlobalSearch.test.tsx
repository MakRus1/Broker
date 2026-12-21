import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceTab } from '../../app/workspace';
import type { SearchHit } from './searchSources';

const state = vi.hoisted(() => ({
  open: false,
  query: '',
  index: 0,
  recent: [] as { id: string; title: string; detail: string; route: string }[],
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState: (initial: unknown) => {
      const index = state.index++;
      return [index === 0 ? state.open : index === 1 ? state.query : initial, vi.fn()];
    },
  };
});
vi.mock('../../app/workspaceSections', () => ({
  sectionForCard: (route: string) => (route.includes('denied') ? undefined : { title: 'section' }),
}));
vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));
vi.mock('../preferences/UserPreferences', () => ({ usePreferences: () => undefined }));
vi.mock('../registry/registryPreferences', () => ({
  preferenceKey: () => 'recent',
  useRegistryPreference: () => [state.recent, vi.fn()],
}));
vi.mock('../../shared/ui/Dialog', () => ({
  Dialog: ({ children }: { children: import('react').ReactNode }) => <div>{children}</div>,
}));
vi.mock('../../shared/ui/Select', () => ({ Select: () => null }));
vi.mock('./searchSources', () => ({
  permittedSources: () => [],
  searchRequest: vi.fn(),
}));

import { GlobalSearch } from './GlobalSearch';

const tab = (route: string) => ({ id: route, title: route, route }) as WorkspaceTab;
const hit = (route: string): SearchHit => ({ id: route, title: route, detail: '', route });
const session = { subject: 'user', permissions: [] } as unknown as Parameters<
  typeof GlobalSearch
>[0]['session'];

function render(tabs: WorkspaceTab[]) {
  state.index = 0;
  return renderToStaticMarkup(<GlobalSearch session={session} tabs={tabs} route="/none" />);
}

describe('GlobalSearch suggestions', () => {
  beforeEach(() => {
    state.open = false;
    state.query = '';
    state.recent = [];
  });

  it('does not traverse suggestion cards when closed or when the trimmed query is long', () => {
    const tabs = new Proxy([tab('/shipments/1')], {
      get(target, property, receiver) {
        if (property === 'filter' || property === 'map' || property === Symbol.iterator) {
          throw new Error('tabs traversed for suggestions');
        }
        return Reflect.get(target, property, receiver);
      },
    });
    state.recent = new Proxy([], {
      get() {
        throw new Error('recent cards traversed for suggestions');
      },
    });
    expect(() => render(tabs)).not.toThrow();
    state.open = true;
    state.query = ' ab ';
    expect(() => render(tabs)).not.toThrow();
  });

  it('shows current permitted suggestions on opening and after returning to a short query', () => {
    state.recent = [hit('/shipments/1'), hit('/shipments/3'), hit('/shipments/denied')];
    const tabs = [tab('/shipments/1'), tab('/contracts/2')];
    expect(render(tabs)).not.toContain('/shipments/3');
    state.open = true;
    const opened = render(tabs);
    expect(opened).toContain('/shipments/1');
    expect(opened).toContain('/contracts/2');
    expect(opened).toContain('/shipments/3');
    expect(opened).not.toContain('/shipments/denied');
    expect(opened.indexOf('/shipments/1')).toBeLessThan(opened.indexOf('/contracts/2'));
    expect(opened.indexOf('/contracts/2')).toBeLessThan(opened.indexOf('/shipments/3'));
    expect(opened.match(/<strong>\/shipments\/1<\/strong>/g)).toHaveLength(1);

    state.query = ' ab ';
    expect(render(tabs)).not.toContain('/shipments/3');
    state.recent = [hit('/shipments/4'), hit('/shipments/denied')];
    state.query = ' a ';
    const returned = render([...tabs, tab('/contracts/5')]);
    expect(returned).toContain('/contracts/5');
    expect(returned).toContain('/shipments/4');
    expect(returned).not.toContain('/shipments/3');
    expect(returned).not.toContain('/shipments/denied');
  });
});
