import { act, Children, isValidElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RegistrySavedViews } from './RegistrySavedViews';
import { sameViewState, type SavedView } from './savedViews';
import type { RegistryColumns } from './RegistryTable';

vi.mock('../localization/Localization', () => ({
  useLocalization: () => ({
    translate: (key: string) =>
      ({ 'views.saved': 'Сохранено', 'views.saving': 'Сохранение' })[key] ?? key,
  }),
}));
vi.mock('../preferences/UserPreferences', () => ({ usePreferences: () => store }));
vi.mock('../../shared/ui/Dialog', () => ({
  Dialog: ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title}>{children}</section>
  ),
}));
vi.mock('../../shared/ui/LookupField', () => ({
  LookupField: ({ footer }: { footer: ReactNode }) => {
    menu = footer;
    return null;
  },
}));
vi.mock('./RegistryRoleDefaults', () => ({
  RegistryRoleDefaults: ({ trigger }: { trigger: () => ReactNode }) => trigger(),
}));
vi.mock('./savedViews', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./savedViews')>();
  return { ...actual, sameViewState: vi.fn(actual.sameViewState) };
});

const definitions: RegistryColumns['definitions'] = [
  { id: 'a', labelKey: 'views.title', width: 200 },
  { id: 'b', labelKey: 'views.title', width: 200 },
];
const columns = definitions.map(({ id, width }) => ({ id, visible: true, width }));
const query = { sort: 'a', descending: false };
const baseView = { id: 'first', name: 'First', query, columns };
const savePersonal = vi.fn();
const saveViews = vi.fn();
let views: SavedView[];
let personal: SavedView[];
let selectedId: string;
let revision: number;
let menu: ReactNode;
const listeners = new Set<() => void>();

// Снимок ключа меняется вместе с его значением. Декодирование выполняет useRegistryPreference.
function readPreference(key: string) {
  if (key === 'views:active') return selectedId;
  if (key === 'views:personal') return personal;
  return views;
}

function publish() {
  revision++;
  for (const listener of listeners) listener();
}

const store = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  snapshot: () => revision,
  snapshotFor: readPreference,
  read: readPreference,
  import: vi.fn(),
  hasPending: () => false,
  set(key: string, value: unknown) {
    if (key === 'views:personal') {
      savePersonal(value);
      personal = value as SavedView[];
    } else if (key === 'views:active') {
      selectedId = value as string;
    } else {
      saveViews(value);
      views = value as SavedView[];
    }
    publish();
  },
};

// Минимальные узлы для React DOM в среде Vitest без браузера.
class ViewNode {
  readonly nodeType: number;
  readonly ownerDocument = viewDocument;
  readonly children: ViewNode[] = [];
  readonly attributes = new Map<string, string>();

  constructor(
    readonly tagName: string,
    public nodeValue = '',
  ) {
    this.nodeType = tagName === '#text' ? 3 : 1;
  }

  get nodeName() {
    return this.tagName;
  }

  get textContent(): string {
    return this.nodeValue + this.children.map((child) => child.textContent).join('');
  }

  set textContent(text: string) {
    this.children.length = 0;
    this.nodeValue = text;
  }

  appendChild(child: ViewNode) {
    this.children.push(child);
    return child;
  }

  removeChild(child: ViewNode) {
    const index = this.children.indexOf(child);
    if (index < 0) throw new Error('Удаляемый узел отсутствует');
    this.children.splice(index, 1);
    return child;
  }

  insertBefore(child: ViewNode, before: ViewNode) {
    const index = this.children.indexOf(before);
    if (index < 0) throw new Error('Опорный узел отсутствует');
    this.children.splice(index, 0, child);
    return child;
  }

  addEventListener() {}
  removeEventListener() {}
  focus() {}

  setAttribute(name: string, value: string) {
    this.attributes.set(name, String(value));
  }

  removeAttribute(name: string) {
    this.attributes.delete(name);
  }
}

const viewDocument = {
  nodeType: 9,
  addEventListener() {},
  removeEventListener() {},
  createElement(tag: string): ViewNode {
    return new ViewNode(tag.toUpperCase());
  },
  createTextNode(text: string): ViewNode {
    return new ViewNode('#text', text);
  },
};

let container: ViewNode;
let root: Root;

// Как в RegistryHeading, новый объект состояния может содержать прежние входные ссылки.
async function render(
  currentQuery: unknown = query,
  overrides: Partial<RegistryColumns> = {},
  active = true,
) {
  await act(async () => {
    root.render(
      <RegistrySavedViews
        state={{
          definitions,
          columns,
          setColumns: vi.fn(),
          newColumns: [],
          acknowledgeColumns: vi.fn(),
          guidanceKey: '',
          viewsKey: 'views',
          view: { query: currentQuery, apply: vi.fn(), active },
          ...overrides,
        }}
      />,
    );
  });
}

async function advance(ms: number) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

function status() {
  const node = container.children[0].children.find(
    (child) => child.attributes.get('role') === 'status',
  );
  if (!node) throw new Error('Индикатор сохранения отсутствует');
  return node;
}

function findCopy(children: ReactNode): (() => void) | undefined {
  for (const child of Children.toArray(children)) {
    if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(child)) continue;
    if (child.type === 'button' && child.props.children === 'views.copy')
      return child.props.onClick;
    const copy = findCopy(child.props.children);
    if (copy) return copy;
  }
  return undefined;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  revision = 0;
  views = [baseView];
  personal = [baseView];
  selectedId = '';
  menu = undefined;
  vi.stubGlobal('window', { document: viewDocument, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = viewDocument.createElement('div');
  root = createRoot(container as unknown as HTMLElement);
});

afterEach(async () => {
  try {
    await act(async () => root.unmount());
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});

it('показывает подсказку в диалоге копирования выбранного представления', async () => {
  selectedId = baseView.id;
  await render();
  const copy = findCopy(menu);
  expect(copy).toBeTypeOf('function');
  await act(async () => copy?.());

  const dialog = container.children[0].children.find(
    (child) => child.attributes.get('aria-label') === 'views.copy',
  );
  expect(dialog?.children[0].children[0].textContent).toBe('views.hint');
});

it('показывает «Сохранено» после записи и использует одно сравнение на состояние', async () => {
  const reorderedQuery = { descending: false, unused: undefined, sort: 'a' };
  await render(reorderedQuery);
  await act(async () => publish());
  await render(reorderedQuery);
  expect(status().attributes.get('data-state')).toBe('views.saved');
  expect(status().textContent).toBe('');
  expect(sameViewState).toHaveBeenCalledTimes(1);
  await advance(400);
  expect(savePersonal).not.toHaveBeenCalled();

  const changedQuery = { ...query, sort: 'b' };
  await render(changedQuery);
  await advance(399);
  await act(async () => publish());
  await render(changedQuery);
  expect(status().attributes.get('data-state')).toBe('views.saving');
  expect(status().textContent).toBe('Сохранение');
  expect(sameViewState).toHaveBeenCalledTimes(2);
  expect(savePersonal).not.toHaveBeenCalled();

  await advance(1);
  expect(savePersonal).toHaveBeenCalledExactlyOnceWith([
    { id: 'personal', name: 'personal', query: changedQuery, columns },
  ]);
  expect(status().attributes.get('data-state')).toBe('views.saved');
  expect(status().textContent).toBe('✓ Сохранено');
  expect(sameViewState).toHaveBeenCalledTimes(3);
  await advance(2499);
  expect(status().textContent).toBe('✓ Сохранено');
  await advance(1);
  expect(status().textContent).toBe('');
  expect(sameViewState).toHaveBeenCalledTimes(3);
});

it('сохраняет выбранное представление через 400 мс при изменении порядка столбцов', async () => {
  selectedId = baseView.id;
  await render();
  await advance(400);
  expect(saveViews).not.toHaveBeenCalled();

  const reorderedColumns = [...columns].reverse();
  const overrides = { columns: reorderedColumns };
  await render(query, overrides);
  await advance(399);
  await render(query, overrides);
  expect(sameViewState).toHaveBeenCalledTimes(2);
  expect(saveViews).not.toHaveBeenCalled();
  await advance(1);
  expect(saveViews).toHaveBeenCalledExactlyOnceWith([{ ...baseView, columns: reorderedColumns }]);
  expect(savePersonal).not.toHaveBeenCalled();
});

it('отменяет запись ширины, когда снимок выбранного представления обновился с тем же идентификатором', async () => {
  selectedId = baseView.id;
  await render();

  const resizedColumns = [{ ...columns[0], width: 300 }, columns[1]];
  await render(query, { columns: resizedColumns });
  expect(sameViewState).toHaveBeenCalledTimes(2);
  await advance(200);

  await act(async () => {
    views = [{ ...baseView, columns: resizedColumns }];
    publish();
  });
  expect(sameViewState).toHaveBeenCalledTimes(3);
  await advance(400);
  expect(saveViews).not.toHaveBeenCalled();
});

it('учитывает ограничения ширины, обязательность, порядок и настройки отсутствующих столбцов', async () => {
  const extra = { id: 'c', labelKey: 'views.title', width: 260, defaultVisible: false } as const;
  const currentDefinitions = [{ ...definitions[0], required: true }, extra, definitions[1]];
  personal = [{ ...baseView, columns: [{ ...columns[0], visible: false, width: 950 }] }];
  const restoredColumns = [
    { id: 'a', visible: true, width: 900 },
    { id: 'c', visible: false, width: 260 },
    columns[1],
  ];
  await render(query, { columns: restoredColumns, definitions: currentDefinitions });
  expect(status().attributes.get('data-state')).toBe('views.saved');
  expect(sameViewState).toHaveBeenCalledTimes(1);
  await advance(400);
  expect(savePersonal).not.toHaveBeenCalled();
});

it('отменяет устаревшие записи при смене определений, выбора или активности', async () => {
  const hiddenColumns = columns.map((column) => ({ ...column, visible: false, width: 300 }));
  views = [{ ...baseView, columns: hiddenColumns }];
  personal = [{ ...baseView, columns: [...hiddenColumns].reverse() }];
  const changedColumns = [{ ...hiddenColumns[0], visible: true }, hiddenColumns[1]];
  const requiredDefinitions = [{ ...definitions[0], required: true }, definitions[1]];
  const overrides = { columns: changedColumns, definitions: requiredDefinitions };

  selectedId = baseView.id;
  await render(query, { columns: changedColumns });
  await advance(200);
  await render(query, overrides);
  expect(sameViewState).toHaveBeenCalledTimes(2);
  await advance(400);
  expect(saveViews).not.toHaveBeenCalled();

  selectedId = '';
  await render(query, overrides);
  await advance(200);
  await render(query, overrides, false);
  await advance(400);
  expect(sameViewState).toHaveBeenCalledTimes(3);
  expect(savePersonal).not.toHaveBeenCalled();
  await render(query, overrides);
  await advance(400);
  expect(savePersonal).toHaveBeenCalledExactlyOnceWith([
    { id: 'personal', name: 'personal', query, columns: changedColumns },
  ]);
});

it('заново отсчитывает 400 мс при изменении определений, пока запрос отличается', async () => {
  const hiddenColumns = [{ ...columns[0], visible: false }, columns[1]];
  views = [{ ...baseView, columns: hiddenColumns }];
  selectedId = baseView.id;
  const changedQuery = { ...query, sort: 'b' };
  const requiredDefinitions = [{ ...definitions[0], required: true }, definitions[1]];

  await render(changedQuery);
  await advance(200);
  await render(changedQuery, { definitions: requiredDefinitions });
  expect(sameViewState).toHaveBeenCalledTimes(2);
  expect(vi.mocked(sameViewState).mock.results.map(({ value }) => value)).toEqual([false, false]);

  await advance(200);
  expect(saveViews).not.toHaveBeenCalled();
  await render(changedQuery, {
    definitions: requiredDefinitions.map((definition) => ({ ...definition })),
  });
  await advance(199);
  expect(saveViews).not.toHaveBeenCalled();
  await advance(1);
  expect(saveViews).toHaveBeenCalledExactlyOnceWith([{ ...baseView, query: changedQuery }]);
});

it('отменяет ожидающую запись прежнего представления при смене выбора', async () => {
  const nextView = { ...baseView, id: 'second', name: 'Second' };
  views = [baseView, nextView];
  selectedId = baseView.id;
  const changedQuery = { ...query, sort: 'b' };

  await render(changedQuery);
  await advance(200);
  selectedId = nextView.id;
  await render(changedQuery);
  expect(sameViewState).toHaveBeenCalledTimes(2);

  await advance(399);
  expect(saveViews).not.toHaveBeenCalled();
  await advance(1);
  expect(saveViews).toHaveBeenCalledExactlyOnceWith([
    baseView,
    { ...nextView, query: changedQuery },
  ]);
  expect(savePersonal).not.toHaveBeenCalled();
});

it('сохраняет снимок в 24 000 символов и отклоняет снимок на символ больше', async () => {
  const emptySnapshot = { id: 'personal', name: 'personal', query: { text: '' }, columns };
  const text = 'x'.repeat(24000 - JSON.stringify(emptySnapshot).length);
  const exactSnapshot = { ...emptySnapshot, query: { text } };
  expect(JSON.stringify(exactSnapshot)).toHaveLength(24000);
  await render(exactSnapshot.query);
  await advance(400);
  expect(savePersonal).toHaveBeenCalledExactlyOnceWith([exactSnapshot]);

  const oversizedQuery = { text: text + 'x' };
  expect(JSON.stringify({ ...exactSnapshot, query: oversizedQuery })).toHaveLength(24001);
  await render(oversizedQuery);
  await advance(400);
  expect(savePersonal).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain('views.tooLarge');
});

it('сохраняет набор в 60 000 байт и отклоняет набор на байт больше', async () => {
  const largeQuery = { text: 'я'.repeat(11000) };
  const otherViews = [
    { ...baseView, id: 'second', query: largeQuery },
    { ...baseView, id: 'third', query: largeQuery },
  ];
  views = [baseView, ...otherViews];
  selectedId = baseView.id;
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;
  const emptySnapshot = { ...baseView, query: { text: '' } };
  const text = 'x'.repeat(60000 - bytes([emptySnapshot, ...otherViews]));
  const exactSnapshot = { ...emptySnapshot, query: { text } };
  const exactViews = [exactSnapshot, ...otherViews];
  expect(bytes(exactViews)).toBe(60000);
  await render(exactSnapshot.query);
  await advance(400);
  expect(saveViews).toHaveBeenCalledExactlyOnceWith(exactViews);

  const oversizedQuery = { text: text + 'x' };
  const oversizedSnapshot = { ...exactSnapshot, query: oversizedQuery };
  expect(JSON.stringify(oversizedSnapshot).length).toBeLessThan(24000);
  expect(bytes([oversizedSnapshot, ...otherViews])).toBe(60001);
  await render(oversizedQuery);
  await advance(400);
  expect(saveViews).toHaveBeenCalledTimes(1);
  expect(container.textContent).toContain('views.tooLarge');
});
