import { describe, expect, it, vi } from 'vitest';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { translate } from '../../../shared/i18n/catalog';
import { WorkspaceAccess, WorkspaceTabs, workspaceTabKey } from './WorkspaceTabs';

vi.mock('../features/localization/Localization', async () => {
  const catalog = await import('../../../shared/i18n/catalog');
  return {
    useLocalization: () => ({ locale: 'ru', translate: catalog.translate.bind(null, 'ru') }),
  };
});
import {
  moveWorkspace,
  openWorkspace,
  restoreWorkspaceHistory,
  restoreWorkspaceSession,
  workspaceAfterClose,
  workspaceAddress,
  workspaceLoginRoute,
  workspaceNavigation,
  workspaceStorageKey,
  serializeWorkspaces,
  clearPreviousWorkspaces,
} from './workspace';
import {
  destinationPosition,
  restoreScrollOffsets,
  serializeScrollOffsets,
} from './workspaceScroll';

const card = '/contracts/11111111-1111-4111-8111-111111111111';
const permissions = ['shipments.read', 'contracts.read'] as const;
const saved = JSON.stringify([
  { route: '/shipments', title: 'Поставки' },
  { route: card, title: 'Договор 15' },
  { route: card, title: 'Повтор' },
]);

describe('Восстановление рабочего места', () => {
  it('начинает с главной и проверяет доступность сохранённого старта', () => {
    expect(restoreWorkspaceSession(null, '', null, permissions)).toEqual({ route: '/', tabs: [] });
    expect(restoreWorkspaceSession(saved, '', card, permissions).route).toBe(card);
    const restricted = restoreWorkspaceSession(saved, '', card, ['shipments.read']);
    expect(restricted.route).toBe('/');
    expect(restricted.tabs).toEqual(openWorkspace([], '/shipments'));
  });

  it('оставляет запрещённую прямую ссылку для сообщения без вкладки и подписи', () => {
    const result = restoreWorkspaceSession(saved, card, '/shipments', ['shipments.read']);
    expect(result.route).toBe(card);
    expect(result.tabs).toEqual(openWorkspace([], '/shipments'));
    expect(restoreWorkspaceSession(saved, card, '/shipments', []).tabs).toEqual([]);
  });

  it('открывает редактор по прямой ссылке на месте уже восстановленной карточки', () => {
    const edit = card + '/edit';
    const result = restoreWorkspaceSession(saved, edit, '/shipments', permissions);
    expect(result.route).toBe(edit);
    expect(result.tabs.map((tab) => tab.route)).toEqual(['/shipments', edit]);
    expect(result.tabs[1].title).toBe('Договор 15');
    expect(openWorkspace(result.tabs, edit)).toBe(result.tabs);
  });

  it('разделяет пользователей и организации даже при разделителях в именах', () => {
    const key = workspaceStorageKey('a', 'b:c');
    expect(key).not.toBe(workspaceStorageKey('a:b', 'c'));
    expect(key).not.toBe(workspaceStorageKey('a', 'c'));
    expect(key).not.toBe(workspaceStorageKey('b', 'b:c'));
  });

  it('проверяет доступ к связанным разделам теми же правами, что и навигация', () => {
    const rfq = card.replace('contracts', 'rfqs');
    const bank = card.replace('contracts', 'bank-accounts/new');
    const raw = JSON.stringify(openWorkspace(openWorkspace([], rfq), bank));
    expect(restoreWorkspaceSession(raw, '', rfq, ['sales.read']).tabs).toEqual(
      openWorkspace([], rfq),
    );
    expect(restoreWorkspaceSession(raw, '', bank, ['counterparties.read']).tabs).toEqual(
      openWorkspace([], bank),
    );
  });

  it('после переноса и обновления возвращает предыдущую доступную запись', () => {
    const tabs = restoreWorkspaceSession(saved, '/contracts', null, permissions).tabs;
    const moved = moveWorkspace(tabs, card, '/shipments', 'before');
    const restored = restoreWorkspaceSession(JSON.stringify(moved), '', '/contracts', permissions);
    const history = restoreWorkspaceHistory(
      JSON.stringify([card, '/sales', '/contracts']),
      restored.tabs,
    );
    expect(history).toEqual([card, '/contracts']);
    expect(workspaceAfterClose(restored.tabs, '/contracts', history)).toBe(card);
    expect(restoreWorkspaceHistory('broken', restored.tabs)).toEqual([]);
  });

  it('восстанавливает отдельные координаты и отбрасывает повреждённые значения', () => {
    const raw = JSON.stringify([[card, 823], ['/shipments', 140], ['bad', -1], null]);
    expect([...restoreScrollOffsets(raw)]).toEqual([
      [card, { y: 823 }],
      ['/shipments', { y: 140 }],
    ]);
    expect(restoreScrollOffsets('broken').size).toBe(0);
  });

  it('отличает новую ссылку от адреса предыдущего владельца', () => {
    const first = workspaceStorageKey('a', 'one');
    const second = workspaceStorageKey('b', 'one');
    const state = { workspaceOwner: first, workspaceRoute: card };
    const start = (address: string, owner: string, entry: typeof state | null) =>
      restoreWorkspaceSession(
        null,
        workspaceAddress(address, owner, entry),
        '/contracts',
        permissions,
      ).route;
    expect(start(card, second, state)).toBe('/contracts');
    expect(start('/shipments', second, state)).toBe('/shipments');
    expect(start('/shipments', second, null)).toBe('/shipments');
    expect(start(card, second, null)).toBe(card);
    expect(start(card, first, state)).toBe(card);
    expect(workspaceAddress(card, '', state)).toBe('');
  });

  it('восстанавливает редактор сразу и после промежуточного экрана загрузки', () => {
    const editor = { y: 823 };
    const loading = destinationPosition(undefined, undefined, false, false);
    expect(destinationPosition(editor, undefined, false, false, true)).toEqual(editor);
    expect(destinationPosition(editor, loading, true, true, true)).toEqual(editor);
    expect(destinationPosition(editor, loading, true, true, false)).toEqual(loading);
    expect(destinationPosition({ y: 100 }, editor, true, true)).toEqual(editor);
  });

  it('сохраняет первую позицию при ста и ста одной открытой записи', () => {
    for (const count of [100, 101]) {
      const positions = new Map<string, { y: number }>();
      for (let index = 0; index < count; index++) {
        positions.set(JSON.stringify([`/contracts/${index}`, true, []]), { y: 823 + index });
      }
      const restored = restoreScrollOffsets(serializeScrollOffsets(positions));
      expect(restored.size).toBe(count);
      expect(restored.get(JSON.stringify(['/contracts/0', true, []]))).toEqual({ y: 823 });
    }
  });
});

function renderTabs(tabs: ReturnType<typeof openWorkspace>, active: string) {
  return createElement(WorkspaceTabs, {
    tabs,
    active,
    onMove: () => {},
    onClose: () => {},
    onCloseAll: () => {},
  });
}

it('показывает локализованную причину отказа без вкладки документа', () => {
  const result = restoreWorkspaceSession(saved, card, null, []);
  const html = renderToStaticMarkup(
    createElement(
      Fragment,
      null,
      renderTabs(result.tabs, result.route),
      createElement(WorkspaceAccess, { route: result.route, permissions: [] }),
    ),
  );
  expect(html).toContain('role="alert"');
  expect(html).toContain(translate('ru', 'workspace.accessDenied'));
  expect(html).not.toContain('role="tab"');
  expect(html).not.toContain('Договор 15');
  expect(renderToStaticMarkup(createElement(WorkspaceAccess, { route: card, permissions }))).toBe(
    '',
  );
});

it('перемещает активную вкладку и после Delete выделяет предыдущую запись', () => {
  let tabs = restoreWorkspaceSession(saved, '/contracts', null, permissions).tabs;
  let active = '/contracts';
  const history = ['/shipments', card, active];
  function press(key: string, altKey = false) {
    const event = { key, altKey, preventDefault: () => {} };
    workspaceTabKey(
      event,
      tabs,
      tabs.findIndex((tab) => tab.id === active),
      (source, target, side) => {
        tabs = moveWorkspace(tabs, source, target, side);
      },
      (id) => {
        active = workspaceAfterClose(tabs, id, history);
        tabs = tabs.filter((tab) => tab.id !== id);
      },
      (index) => {
        active = tabs[index].id;
      },
    );
    return renderToStaticMarkup(renderTabs(tabs, active));
  }
  const moved = press('ArrowLeft', true);
  expect(moved.indexOf('>Договоры<')).toBeLessThan(moved.indexOf('>Договор 15<'));
  expect(moved).toMatch(/aria-selected="true"[^>]*>Договоры</);
  const closed = press('Delete');
  expect(closed).not.toContain('>Договоры<');
  expect(closed).toMatch(/aria-selected="true"[^>]*>Договор 15</);
  expect(press('Home')).toMatch(/aria-selected="true"[^>]*>Поставки</);
});

it('после нового входа возвращает адрес только прежнему владельцу, а внешнюю ссылку проверяет по правам', () => {
  const owner = workspaceStorageKey('a', 'one', 'actor');
  const raw = JSON.stringify({ address: card, owner });
  expect(workspaceLoginRoute(raw, owner)).toBe(card);
  expect(workspaceLoginRoute(raw, workspaceStorageKey('a', 'two', 'actor'))).toBe('');
  expect(workspaceLoginRoute(raw, workspaceStorageKey('a', 'one', 'other'))).toBe('');
  expect(workspaceLoginRoute(raw, workspaceStorageKey('b', 'one', 'actor'))).toBe('');
  const direct = workspaceLoginRoute(JSON.stringify({ address: card }), owner);
  expect(direct).toBe(card);
  expect(restoreWorkspaceSession(saved, direct, '/shipments', ['shipments.read']).tabs).toEqual(
    openWorkspace([], '/shipments'),
  );
  expect(workspaceLoginRoute('broken', owner)).toBe('');
  expect(workspaceLoginRoute(JSON.stringify({ address: 'https://example.com' }), owner)).toBe('');
});

it('повторная ссылка, перенос и закрытие соседней вкладки сохраняют редактор до явной отмены', () => {
  for (const edit of [
    card + '/edit',
    '/transportations/11111111-1111-4111-8111-111111111111/route',
  ]) {
    const view = edit.slice(0, edit.lastIndexOf('/'));
    const tabs = moveWorkspace(
      openWorkspace(openWorkspace([], '/shipments'), edit),
      view,
      '/shipments',
      'before',
    );
    const next = workspaceNavigation(view, tabs[0].route, true);
    expect(next).toBe(edit);
    expect(openWorkspace(tabs, next)).toBe(tabs);
    expect(workspaceAfterClose(tabs, '/shipments', [view, '/shipments'])).toBe(edit);
    expect(workspaceNavigation(view, edit, false)).toBe(view);
    expect(workspaceNavigation('/shipments', edit, true)).toBe('/shipments');
  }
});

it('явный адрес главной важнее сохранённого документа и сохраняется при входе', () => {
  const scope = workspaceStorageKey('a', 'one');
  const home = workspaceLoginRoute(JSON.stringify({ address: '/', owner: scope }), scope);
  expect(home).toBe('/');
  expect(workspaceAddress('/', scope, { workspaceRoute: '/', workspaceOwner: 'old' })).toBe('/');
  expect(workspaceLoginRoute(JSON.stringify({ address: '/', owner: 'old' }), scope)).toBe('/');
  expect(restoreWorkspaceSession(saved, home, card, permissions).route).toBe('/');
  expect(restoreWorkspaceSession(saved, '', card, permissions).route).toBe(card);
  expect(restoreWorkspaceSession(saved, '/', card, permissions).tabs).toHaveLength(2);
});

it('при обновлении оставляет только маршруты владельца, при смене сессии очищает их', () => {
  const scope = workspaceStorageKey('a', 'one');
  const snapshot = serializeWorkspaces(
    restoreWorkspaceSession(saved, card, null, permissions).tabs,
  );
  expect(snapshot).not.toContain('Договор 15');
  for (const next of [
    workspaceStorageKey('a', 'two'),
    workspaceStorageKey('b', 'one'),
    workspaceStorageKey('a', 'one', 'other'),
    '',
  ]) {
    const data = new Map([
      [scope, snapshot],
      [scope + ':active', card],
      [scope + ':history', JSON.stringify([card])],
      [scope + ':scroll', JSON.stringify([[card, 320]])],
      ['broker:workspaces:a', saved],
      ['broker:workspaces:a:active', card],
      ['broker:workspace-entry', card],
      ['broker:login-return', card],
      ['broker:recent-owner:a', scope],
      ['unrelated', 'keep'],
    ]);
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (key: string) => {
        data.delete(key);
      },
    };
    clearPreviousWorkspaces(storage, scope);
    expect(data.size).toBe(5);
    const restored = restoreWorkspaceSession(
      data.get(scope) ?? null,
      '',
      data.get(scope + ':active') ?? null,
      permissions,
    );
    expect(restored.route).toBe(card);
    expect(restored.tabs.map((tab) => tab.route)).toEqual(['/shipments', card]);
    expect(restoreWorkspaceSession(snapshot, '', card, []).tabs).toEqual([]);
    clearPreviousWorkspaces(storage, next);
    expect([...data]).toEqual([['unrelated', 'keep']]);
  }
});
