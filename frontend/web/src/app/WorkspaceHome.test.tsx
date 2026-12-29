import { Children, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import type { Session } from '../shared/api/session';
import { WorkspaceHome } from './WorkspaceHome';

const values = new Map<string, unknown>();
const set = vi.fn();

vi.mock('../features/localization/Localization', () => ({
  useLocalization: () => ({ translate: (key: string) => key }),
}));
vi.mock('../features/preferences/UserPreferences', () => ({
  usePreferences: () => ({ read: (key: string) => values.get(key), set }),
}));
vi.mock('../features/registry/registryPreferences', () => ({
  preferenceKey: (_subject: string, registry: string, name: string) => `${registry}/${name}`,
  useRegistryPreference: (key: string) => [values.get(key) ?? [], set],
}));

afterEach(() => {
  values.clear();
  set.mockClear();
  vi.unstubAllGlobals();
});

type ElementProps = {
  children?: ReactNode;
  href?: string;
  className?: string;
  onClick?: () => void;
  ref?: { current: unknown };
};

function renderHome(permissions: Session['permissions']) {
  const session = { subject: 'reader', permissions } as Session;
  const location = { hash: '#/' };
  vi.stubGlobal('location', location);
  const buttons: ElementProps[] = [];
  const focus = vi.fn();
  const catalog = { open: false };

  // При серверном рендеринге React не привязывает ссылки к DOM.
  // Фиксируем адрес именно того элемента, которому компонент передал ref.
  function inspect(content: ReactNode, inCatalog = false) {
    Children.forEach(content, (child) => {
      if (!isValidElement<ElementProps>(child)) return;
      const props = child.props;
      if (child.type === 'button') buttons.push(props);
      if (child.type === 'details' && props.ref) props.ref.current = catalog;
      if (inCatalog && child.type === 'a' && props.ref) {
        props.ref.current = { focus: () => focus(props.href, catalog.open) };
      }
      inspect(props.children, inCatalog || child.type === 'details');
    });
  }
  function InspectHome() {
    const home = WorkspaceHome({ session });
    inspect(home);
    return home;
  }
  const html = renderToStaticMarkup(<InspectHome />);
  return { html, buttons, catalog, focus, location };
}

it('переводит фокус на первый доступный реестр при каждом выборе без перехода', () => {
  const { html, buttons, catalog, focus, location } = renderHome([
    'transportations.read',
    'shipments.read',
  ]);
  expect(html).toContain('home.savedViews');
  expect(html).toContain('home.viewsHint');
  expect(html).not.toContain('#/sales');
  const choose = buttons.find((button) => button.children === 'home.chooseRegistry');
  expect(choose).toMatchObject({ type: 'button', 'aria-controls': 'home-catalog' });
  expect(html).toContain('id="home-catalog"');
  expect(catalog.open).toBe(false);
  choose?.onClick?.();
  expect(catalog.open).toBe(true);
  choose?.onClick?.();
  expect(focus.mock.calls).toEqual([
    ['#/shipments', true],
    ['#/shipments', true],
  ]);
  expect(location.hash).toBe('#/');
  expect(set).not.toHaveBeenCalled();
});

it('пропускает недоступные поставки после раскрытия каталога из избранного', () => {
  const { html, buttons, catalog, focus, location } = renderHome(['transportations.read']);
  expect(html).not.toContain('#/shipments');
  buttons.find((button) => button.children === 'home.chooseSections')?.onClick?.();
  expect(catalog.open).toBe(true);
  expect(focus).not.toHaveBeenCalled();
  buttons.find((button) => button.children === 'home.chooseRegistry')?.onClick?.();
  expect(focus).toHaveBeenCalledWith('#/transportations', true);
  expect(location.hash).toBe('#/');
});

it('скрывает недоступные списки, избранное, недавние карточки и кнопки выбора', () => {
  values.set('shipments/saved-views', [
    { id: 'one', name: 'Private list', query: {}, columns: [] },
  ]);
  values.set('home/favorites', ['section:/shipments']);
  values.set('search/recent', [recent]);
  const { html, buttons } = renderHome([]);
  expect(html).toContain('home.noAccess');
  expect(html).not.toContain('Private list');
  expect(html).not.toContain(recent.title);
  expect(html).not.toContain('nav.shipments');
  expect(buttons).toHaveLength(0);
});

const recent = {
  title: 'Recent shipment',
  route: '/shipments/11111111-1111-4111-8111-111111111111',
};

it('восстанавливает фильтры и столбцы, сохраняет избранное и недавние карточки', () => {
  const view = {
    id: 'one',
    name: 'North',
    query: { region: 'north' },
    columns: [{ id: 'route', visible: true, width: 180 }],
  };
  values.set('shipments/saved-views', [view]);
  values.set('home/favorites', ['view:shipments:one']);
  values.set('search/recent', [recent]);
  const { html, buttons, location } = renderHome(['shipments.read']);
  expect(html).not.toContain('home.viewsHint');
  expect(html).not.toContain('home.chooseRegistry');
  expect(html).toContain(recent.title);
  expect(html).toContain('#' + recent.route);
  expect(html.match(/North/g)).toHaveLength(2);
  const records = buttons.filter((button) => button.className === 'home-record');
  expect(records).toHaveLength(2);
  records[1].onClick?.();
  expect(set.mock.calls).toEqual([
    ['shipments/query', view.query],
    ['shipments/columns', view.columns],
    ['shipments/saved-views:active', view.id],
  ]);
  expect(location.hash).toBe('/shipments');
});
