import { isValidElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BankAccount } from '../../shared/api/bff';
import { LookupField } from '../../shared/ui/LookupField';
import { BankAccountSelect } from './BankAccountSelect';

const request = vi.hoisted(() => vi.fn());
const hooks = vi.hoisted(() => ({
  index: 0,
  fieldKey: null as string | null,
  slots: [] as unknown[],
  effects: [] as (() => void)[],
  cleanups: new Map<number, () => void>(),
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  function useRef<T>(initial: T) {
    const index = hooks.index++;
    if (!(index in hooks.slots)) hooks.slots[index] = { current: initial };
    return hooks.slots[index] as { current: T };
  }
  function changed(previous: readonly unknown[], next: readonly unknown[]) {
    return previous.length !== next.length || next.some((v, i) => !Object.is(v, previous[i]));
  }
  return {
    ...actual,
    useId: () => 'lookup',
    useRef,
    useState(initial: unknown) {
      const state = useRef(initial);
      return [
        state.current,
        (update: unknown) => {
          state.current = typeof update === 'function' ? update(state.current) : update;
        },
      ];
    },
    useCallback<T>(callback: T, deps: readonly unknown[]) {
      const saved = useRef({ callback, deps });
      if (changed(saved.current.deps, deps)) saved.current = { callback, deps };
      return saved.current.callback;
    },
    useEffect(effect: () => void | (() => void), deps: readonly unknown[]) {
      const index = hooks.index;
      const previous = useRef<readonly unknown[] | undefined>(undefined);
      if (previous.current && !changed(previous.current, deps)) return;
      previous.current = deps;
      hooks.effects.push(() => {
        hooks.cleanups.get(index)?.();
        hooks.cleanups.delete(index);
        const cleanup = effect();
        if (cleanup) hooks.cleanups.set(index, cleanup);
      });
    },
  };
});

vi.mock('../../shared/api/bff', () => ({ api: request }));
vi.mock('../../shared/forms/RelatedCreation', () => ({ useRelatedCreate: () => undefined }));
vi.mock('react-dom', () => ({ createPortal: (children: ReactNode) => children }));
vi.mock('../../shared/ui/Select', () => ({ Chevron: () => null }));
vi.mock('../localization/Localization', () => {
  const translate = (key: string) => key;
  return { useLocalization: () => ({ translate }) };
});

type Props = Parameters<typeof BankAccountSelect>[0];
const defaults: Props = {
  owner: 'company',
  label: 'Счёт',
  value: 'selected',
  currency: 'RUB',
  session: { permissions: [] } as unknown as Props['session'],
  onChange: vi.fn(),
};
const account: BankAccount = {
  id: 'selected',
  counterparty_id: 'company',
  revision: 1,
  name: 'Основной',
  number: '1234',
  currency: 'RUB',
  bank_name: 'Банк',
  bic: null,
  swift: null,
  correspondent_account: null,
  iban: null,
  is_primary: true,
  archived: false,
};
const updated = { ...account, name: 'Новый', revision: 2 };

function render(overrides: Partial<Props> = {}) {
  hooks.index = 0;
  const field = BankAccountSelect({ ...defaults, ...overrides });
  expect(field.type).toBe(LookupField);
  // React discards the child component's hooks when its key changes.
  if (hooks.fieldKey !== field.key) {
    for (const [index, cleanup] of hooks.cleanups) {
      if (index < hooks.index) continue;
      cleanup();
      hooks.cleanups.delete(index);
    }
    hooks.slots.length = hooks.index;
    hooks.fieldKey = field.key;
  }
  hooks.effects.splice(0).forEach((effect) => effect());
  return field.props as Parameters<typeof LookupField<BankAccount>>[0];
}

interface Control {
  children?: ReactNode;
  role?: string;
  value?: string;
  'aria-expanded'?: boolean;
  'aria-selected'?: boolean;
  'aria-busy'?: boolean;
  onFocus?: () => void;
  onChange?: (event: { target: { value: string } }) => void;
  onKeyDown?: (event: {
    key: string;
    preventDefault: () => void;
    stopPropagation: () => void;
  }) => void;
}

function controls(tree: ReactNode): Control[] {
  if (Array.isArray(tree)) return tree.flatMap(controls);
  if (!isValidElement<Control>(tree)) return [];
  return [tree.props, ...controls(tree.props.children)];
}

function textOf(tree: ReactNode): string {
  if (Array.isArray(tree)) return tree.map(textOf).join('');
  if (isValidElement<Control>(tree)) return textOf(tree.props.children);
  return typeof tree === 'string' ? tree : '';
}

function view(overrides: Partial<Props> = {}) {
  const field = render(overrides);
  const tree = LookupField<BankAccount>(field);
  hooks.effects.splice(0).forEach((effect) => effect());
  const all = controls(tree);
  const options = all.filter((item) => item.role === 'option');
  return {
    selectedLabel: field.selectedLabel,
    input: all.find((item) => item.role === 'combobox')!,
    busy: all.find((item) => item.role === 'listbox')?.['aria-busy'],
    error: textOf(all.find((item) => item.role === 'alert')?.children),
    options: options.map((item) => textOf(item.children)),
    selected: options.map((item) => item['aria-selected']),
  };
}

function openDirectory() {
  vi.useFakeTimers();
  const listeners = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('window', { ...listeners, setTimeout });
  vi.stubGlobal('document', { ...listeners, body: {} });
  view().input.onFocus!();
  view();
}

async function enterQuery(value: string) {
  view().input.onChange!({ target: { value } });
  view();
  await vi.advanceTimersByTimeAsync(250);
}

function closeDirectory(overrides: Partial<Props> = {}) {
  view(overrides).input.onKeyDown!({
    key: 'Escape',
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  });
  const closed = view(overrides);
  expect(closed.input['aria-expanded']).toBe(false);
  expect(closed.options).toEqual([]);
  return closed.input.value;
}

function defer() {
  let resolve!: (result: { items: BankAccount[] }) => void;
  let reject!: (error: Error) => void;
  const response = new Promise<{ items: BankAccount[] }>((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  request.mockReturnValueOnce(response);
  return {
    succeed: (...items: BankAccount[]) => resolve({ items }),
    fail: () => reject(new Error('Ошибка загрузки')),
  };
}

afterEach(() => {
  hooks.cleanups.forEach((cleanup) => cleanup());
  hooks.cleanups.clear();
  hooks.fieldKey = null;
  hooks.slots = [];
  hooks.effects = [];
  request.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each(['успех', 'ошибка'])(
  'поздний ответ начальной загрузки (%s) не меняет подпись',
  async (outcome) => {
    const initial = defer();
    const search = defer();
    const page = render().load('нов', new AbortController().signal);
    search.succeed(updated);
    expect((await page).items).toEqual([updated]);
    expect(render().selectedLabel).toBe('Новый · 1234 · RUB');
    if (outcome === 'успех') initial.succeed(account);
    else initial.fail();
    await Promise.resolve();
    await Promise.resolve();
    expect(render().selectedLabel).toBe('Новый · 1234 · RUB');
    expect(request).toHaveBeenCalledTimes(2);
  },
);

it('показывает начальную подпись до успешного ответа поиска', async () => {
  const initial = defer();
  const search = defer();
  const page = render().load('', new AbortController().signal);
  initial.succeed(account);
  await Promise.resolve();
  expect(render().selectedLabel).toBe('Основной · 1234 · RUB');
  search.succeed(updated);
  await page;
  expect(render().selectedLabel).toBe('Новый · 1234 · RUB');
});

it.each(['владелец', 'сессия'])('изолирует запросы при смене контекста (%s)', async (kind) => {
  const initial = defer();
  const oldSearch = defer();
  const next = defer();
  const oldPage = render().load('', new AbortController().signal);
  const initialSignal = request.mock.calls[0][3] as AbortSignal;
  const props = kind === 'владелец' ? { owner: 'other' } : { session: { ...defaults.session } };
  render(props);
  expect(initialSignal.aborted).toBe(true);
  next.succeed(updated);
  await Promise.resolve();
  expect(render(props).selectedLabel).toBe('Новый · 1234 · RUB');
  initial.succeed(account);
  oldSearch.succeed(account);
  expect((await oldPage).items).toEqual([]);
  expect(render(props).selectedLabel).toBe('Новый · 1234 · RUB');
});

describe.each(['владелец', 'сессия'])('Смена контекста (%s)', (kind) => {
  it('убирает уже показанные строки в первом рендере нового контекста', async () => {
    const initial = defer();
    const oldSearch = defer();
    openDirectory();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    initial.succeed(account);
    oldSearch.succeed(account, { ...account, id: 'old', name: 'Чужой' });
    await vi.advanceTimersByTimeAsync(0);
    const previous = view();
    expect(previous.busy).toBe(false);
    expect(previous.options).toEqual(['Основной · 1234 · RUB', 'Чужой · 1234 · RUB']);
    expect(previous.selected).toEqual([true, false]);

    const props = { ...defaults };
    if (kind === 'владелец') props.owner = 'other';
    else props.session = { ...defaults.session };
    const next = defer();
    const newSearch = defer();
    const first = view(props);
    expect(request).toHaveBeenCalledTimes(3);
    expect(first.options).toEqual([]);
    expect(first.input.value).toBe('finance.accountUnavailable');
    first.input.onFocus!();
    const reopened = view(props);
    expect(reopened.options).toEqual([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(4);
    const loading = view(props);
    expect(loading.busy).toBe(true);
    expect(loading.options).toEqual([]);
    const current = { ...updated, counterparty_id: props.owner };
    next.succeed(current);
    newSearch.succeed(current);
    await vi.advanceTimersByTimeAsync(0);
    expect(view(props).options).toEqual(['Новый · 1234 · RUB']);
    expect(closeDirectory(props)).toBe('Новый · 1234 · RUB');
  });

  it.each(['до', 'после'])('старые строки не появляются %s нового ответа', async (when) => {
    const initial = defer();
    const oldSearch = defer();
    const next = defer();
    const newSearch = defer();
    openDirectory();
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(2);
    const oldSignal = request.mock.calls[1][3] as AbortSignal;
    const props = { ...defaults };
    if (kind === 'владелец') props.owner = 'other';
    else props.session = { ...defaults.session };
    const first = view(props);
    expect(first.options).toEqual([]);
    expect(oldSignal.aborted).toBe(true);
    first.input.onFocus!();
    view(props);
    await vi.advanceTimersByTimeAsync(0);
    expect(request).toHaveBeenCalledTimes(4);
    expect(request.mock.calls[3][1]).toBe(props.session);
    expect(request.mock.calls[3][2]).toEqual({ counterparty_id: props.owner });
    const current = { ...updated, counterparty_id: props.owner };
    async function finishOld() {
      initial.succeed(account);
      oldSearch.succeed(account, { ...account, id: 'old', name: 'Чужой' });
      await vi.advanceTimersByTimeAsync(0);
    }
    if (when === 'до') {
      await finishOld();
      const loading = view(props);
      expect(loading.options).toEqual([]);
      expect(loading.busy).toBe(true);
      expect(loading.selectedLabel).toBe('finance.accountUnavailable');
    }
    next.succeed(current);
    newSearch.succeed(current);
    await vi.advanceTimersByTimeAsync(0);
    const loaded = view(props);
    expect(loaded.options).toEqual(['Новый · 1234 · RUB']);
    expect(loaded.selectedLabel).toBe('Новый · 1234 · RUB');
    if (when === 'после') await finishOld();
    expect(view(props).options).toEqual(['Новый · 1234 · RUB']);
    expect(view(props).selected).toEqual([true]);
    expect(closeDirectory(props)).toBe('Новый · 1234 · RUB');
  });
});

it('повторный ввод после ошибки показывает отфильтрованные строки LookupField', async () => {
  const initial = defer();
  const failed = defer();
  openDirectory();
  await enterQuery('БАН');
  expect(request).toHaveBeenCalledTimes(2);
  initial.succeed(account);
  failed.fail();
  await vi.advanceTimersByTimeAsync(0);
  expect(view().error).toContain('Ошибка загрузки');
  expect(view().options).toEqual([]);
  const retry = defer();
  await enterQuery('БАНК');
  expect(request).toHaveBeenCalledTimes(3);
  expect(view().busy).toBe(true);
  expect(view().error).toBe('');
  retry.succeed(
    { ...updated, archived: true, currency: 'EUR' },
    { ...account, id: 'active' },
    { ...account, id: 'archived', name: 'Архивный', archived: true },
    { ...account, id: 'foreign', name: 'Валютный', currency: 'EUR' },
    { ...account, id: 'unmatched', bank_name: 'Другой' },
  );
  await vi.advanceTimersByTimeAsync(0);
  const result = view();
  expect(result.busy).toBe(false);
  expect(result.options).toEqual([
    'Новый · 1234 · EURfinance.archivedAccountSuffix',
    'Основной · 1234 · RUB',
  ]);
  expect(result.selected).toEqual([true, false]);
  expect(closeDirectory()).toBe('Новый · 1234 · EURfinance.archivedAccountSuffix');
});

it('Escape отменяет поиск и поздний ответ не меняет повторно открытый список', async () => {
  const initial = defer();
  const cancelled = defer();
  openDirectory();
  await enterQuery('БАНК');
  initial.succeed(account);
  await vi.advanceTimersByTimeAsync(0);
  const signal = request.mock.calls[1][3] as AbortSignal;
  expect(signal.aborted).toBe(false);
  expect(view().busy).toBe(true);
  expect(closeDirectory()).toBe('Основной · 1234 · RUB');
  expect(signal.aborted).toBe(true);
  const reopened = defer();
  view().input.onFocus!();
  view();
  await vi.advanceTimersByTimeAsync(0);
  expect(request).toHaveBeenCalledTimes(3);
  reopened.succeed(account);
  await vi.advanceTimersByTimeAsync(0);
  expect(view().options).toEqual(['Основной · 1234 · RUB']);
  cancelled.succeed(updated, { ...account, id: 'late', name: 'Запоздалый' });
  await vi.advanceTimersByTimeAsync(0);
  expect(view().options).toEqual(['Основной · 1234 · RUB']);
  expect(closeDirectory()).toBe('Основной · 1234 · RUB');
});

it('позволяет повторить поиск после ошибки и сохраняет фильтры и выбранный счёт', async () => {
  const initial = defer();
  const failed = defer();
  const page = render().load('', new AbortController().signal);
  failed.fail();
  await expect(page).rejects.toThrow('Ошибка загрузки');
  initial.succeed(account);
  await Promise.resolve();
  expect(render().selectedLabel).toBe('Основной · 1234 · RUB');
  const retry = defer();
  const result = render().load('БАНК', new AbortController().signal);
  const selected = { ...updated, archived: true, currency: 'EUR' };
  const active = { ...account, id: 'active' };
  retry.succeed(
    selected,
    active,
    { ...account, id: 'archived', archived: true },
    { ...account, id: 'foreign', currency: 'EUR' },
    { ...account, id: 'unmatched', bank_name: 'Другой' },
  );
  expect((await result).items).toEqual([selected, active]);
  expect(render().selectedLabel).toBe('Новый · 1234 · EURfinance.archivedAccountSuffix');
});

it('отменённый поиск не заменяет подпись и не блокирует начальную загрузку', async () => {
  const initial = defer();
  const search = defer();
  const controller = new AbortController();
  const page = render().load('', controller.signal);
  expect(request.mock.calls[1][3]).toBe(controller.signal);
  controller.abort();
  search.succeed(updated);
  await page;
  expect(render().selectedLabel).toBe('finance.accountUnavailable');
  initial.succeed(account);
  await Promise.resolve();
  expect(render().selectedLabel).toBe('Основной · 1234 · RUB');
});
